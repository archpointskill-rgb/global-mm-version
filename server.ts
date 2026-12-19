import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstrologyEngine } from './server/engine/AstrologyEngine.ts';
import { FourBirdSynthesisEngine, type SynthesisInputs } from './server/engine/FourBirdSynthesisEngine.ts';
import { GeoResolverService } from './server/services/GeoResolverService.ts';
import { GeniusInsightsParser } from './server/services/GeniusInsightsParser.ts';
import { fetchPublicGoogleSheet } from './server/services/PublicSheetService.ts';
import {
  analyzeModalityImage,
  type VisionSkillId,
} from './server/services/ModalityVisionService.ts';
import { generatePersonalizedNarratives } from './server/services/ReportNarrativeService.ts';
import { rankCandidatesByEmbedding } from './server/services/SemanticMatchService.ts';
import { analyzeUploadedDocument } from './server/services/DocumentAnalysisService.ts';
import { evaluateDossierDecision } from './server/services/DecisionTriageService.ts';
import {
  EKASA_DRIVE_SKILLS_FOLDER_URL,
  EKASA_SKILL_DEFINITIONS,
  updateRuntimeSkillDefinition,
} from './server/skills/skillDefinitions.ts';
import { buildDeterministicPhrasing } from './src/utils/ekasaReportHelpers.ts';
import type { LockedCoreData, SkillId } from './src/types/ekasa.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const from = process.env.SMTP_FROM?.trim() || user;
  if (!host || !user || !pass) return null;
  return {
    from,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    }),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'EKASA Global Advisory Engine — Arch Point Wellness Pvt. Ltd.',
      version: '2.2.0',
      sharedAppUrl: (process.env.SHARED_APP_URL || '').trim(),
      appUrl: (process.env.APP_URL || '').trim(),
    });
  });

  app.get('/api/skills/definitions', (_req: Request, res: Response) => {
    res.json({ definitions: EKASA_SKILL_DEFINITIONS });
  });

  app.post('/api/skills/override', (req: Request, res: Response) => {
    try {
      const { skillId, version, title, methodology, markdownRulebook, mandatoryChecks } = req.body ?? {};
      if (!['face', 'palm', 'handwriting', 'astrology', 'voice', 'chakra'].includes(skillId)) {
        res.status(400).json({ error: 'Valid skillId required.' });
        return;
      }
      const updated = updateRuntimeSkillDefinition(skillId as SkillId, {
        ...(typeof version === 'string' && version.trim() ? { version: version.trim().slice(0, 32) } : {}),
        ...(typeof title === 'string' && title.trim() ? { title: title.trim().slice(0, 120) } : {}),
        ...(typeof methodology === 'string' && methodology.trim() ? { methodology: methodology.trim().slice(0, 200) } : {}),
        ...(typeof markdownRulebook === 'string' && markdownRulebook.trim()
          ? { markdownRulebook: markdownRulebook.trim().slice(0, 25000) }
          : {}),
        ...(Array.isArray(mandatoryChecks) && mandatoryChecks.length > 0
          ? { mandatoryChecks: mandatoryChecks.map((x) => String(x)).slice(0, 25) }
          : {}),
      });
      res.json({ definition: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update runtime skill.' });
    }
  });

  app.post('/api/skills/sync-drive', async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.body?.folderUrl || EKASA_DRIVE_SKILLS_FOLDER_URL).trim();
      const folderMatch =
        rawUrl.match(/\/folders\/([a-zA-Z0-9_-]{15,})/) ||
        rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{15,})/) ||
        rawUrl.match(/^([a-zA-Z0-9_-]{18,})$/);
      const folderId = folderMatch?.[1];
      if (!folderId) {
        res.status(400).json({ error: 'Provide a valid Google Drive folder URL or folder ID.' });
        return;
      }

      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

      const resolveSkillIdFromName = (name: string): SkillId | null => {
        const lower = name.toLowerCase();
        if (lower.includes('face') || lower.includes('mianxiang') || lower.includes('physiognomy')) return 'face';
        if (lower.includes('palm') || lower.includes('chiromancy')) return 'palm';
        if (lower.includes('handwriting') || lower.includes('graphology')) return 'handwriting';
        if (lower.includes('astrology') || lower.includes('vedic') || lower.includes('parasari')) return 'astrology';
        if (lower.includes('voice') || lower.includes('acoustic')) return 'voice';
        if (lower.includes('chakra') || lower.includes('genius')) return 'chakra';
        return null;
      };

      const filesToSync: Array<{ id: string; name: string; content: string }> = [];

      if (bearerToken) {
        const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
        const listRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=30&fields=files(id,name,mimeType)`,
          { headers: { Authorization: `Bearer ${bearerToken}` } }
        );
        if (listRes.ok) {
          const listed = (await listRes.json()) as {
            files?: Array<{ id: string; name: string; mimeType?: string }>;
          };
          for (const file of listed.files || []) {
            const isDoc = file.mimeType === 'application/vnd.google-apps.document';
            if (!isDoc && !/\.(md|txt)$/i.test(file.name)) continue;
            const dlUrl = isDoc
              ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`
              : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
            const dlRes = await fetch(dlUrl, {
              headers: { Authorization: `Bearer ${bearerToken}` },
            });
            if (dlRes.ok) {
              filesToSync.push({ id: file.id, name: file.name, content: await dlRes.text() });
            }
          }
        }
      }

      if (filesToSync.length === 0) {
        const seen = new Set<string>();
        const embedRes = await fetch(
          `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        if (embedRes.ok) {
          const embedHtml = await embedRes.text();
          const entryRegex = /id="entry-([a-zA-Z0-9_-]{20,45})"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
          for (const match of embedHtml.matchAll(entryRegex)) {
            const fileId = match[1];
            const fileName = match[2].trim();
            if (seen.has(fileId) || !/\.(md|txt)$/i.test(fileName)) continue;
            seen.add(fileId);
            const dlRes = await fetch(
              `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
              { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' }
            );
            if (dlRes.ok) {
              filesToSync.push({ id: fileId, name: fileName, content: await dlRes.text() });
            }
          }
        }
      }

      if (filesToSync.length === 0) {
        const folderRes = await fetch(`https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (!folderRes.ok) {
          res.status(400).json({
            error:
              'Unable to access the Google Drive folder. Share the folder publicly or connect your Google Workspace Drive account first.',
          });
          return;
        }
        const html = await folderRes.text();
        const decoded = html
          .replace(/\\x([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&');
        const regex = new RegExp(`"([a-zA-Z0-9_-]{20,45})",\\["${folderId}"\\],"([^"]+)"`, 'g');
        const seen = new Set<string>();
        for (const match of decoded.matchAll(regex)) {
          const fileId = match[1];
          const fileName = match[2];
          if (seen.has(fileId) || !/\.(md|txt)$/i.test(fileName)) continue;
          seen.add(fileId);
          const dlRes = await fetch(
            `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
            { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' }
          );
          if (dlRes.ok) {
            filesToSync.push({ id: fileId, name: fileName, content: await dlRes.text() });
          }
        }
      }

      if (filesToSync.length === 0) {
        res.status(404).json({
          error: 'No readable .md or .txt skill files were found inside that Google Drive folder.',
        });
        return;
      }

      const bumpVersion = (ver: string): string => {
        const parts = ver.match(/^(\d+)\.(\d+)\.(\d+)/);
        if (!parts) return `${ver}-updated`;
        const major = Number(parts[1]);
        const minor = Number(parts[2]);
        const patch = Number(parts[3]);
        return `${major}.${minor}.${patch + 1}`;
      };

      const synced: Array<{ skillId: SkillId; fileName: string; version: string }> = [];
      for (const file of filesToSync) {
        const skillId = resolveSkillIdFromName(file.name);
        if (!skillId) continue;
        const base = EKASA_SKILL_DEFINITIONS[skillId];
        const verMatch = file.content.match(/version[:\s]+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i);
        const nextVersion = verMatch
          ? verMatch[1]
          : file.content.trim() === base.markdownRulebook.trim()
            ? base.version
            : bumpVersion(base.version);
        const updated = updateRuntimeSkillDefinition(skillId, {
          version: nextVersion,
          markdownRulebook: file.content.trim().slice(0, 30000),
        });
        synced.push({ skillId, fileName: file.name, version: updated.version });
      }

      if (synced.length === 0) {
        res.status(422).json({
          error: 'Files were found in Drive, but none matched EKASA skill names (face, palm, handwriting, astrology, voice, chakra).',
        });
        return;
      }

      res.json({
        folderId,
        synced,
        definitions: EKASA_SKILL_DEFINITIONS,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google Drive skill sync failed.' });
    }
  });

  app.get('/api/geo/resolve', async (req: Request, res: Response) => {
    try {
      const place = String(req.query.place || '').trim();
      const birthDate = typeof req.query.date === 'string' ? req.query.date : undefined;
      if (!place || place.length < 2) {
        res.status(400).json({ error: 'Place name query (at least 2 chars) is required.' });
        return;
      }
      const matches = await GeoResolverService.resolvePlace(place, birthDate);
      res.json({ matches, primary: matches[0] || null });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to resolve location.' });
    }
  });

  app.get('/api/geo/reverse', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      const birthDate = typeof req.query.date === 'string' ? req.query.date : undefined;
      if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        res.status(400).json({ error: 'Valid lat/lon coordinates required.' });
        return;
      }
      const resolved = await GeoResolverService.reverseCoordinates(lat, lon, birthDate);
      res.json({ resolved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Reverse location lookup failed.' });
    }
  });

  app.post('/api/skills/parse-genius-insights', async (req: Request, res: Response) => {
    try {
      const { fileName, textContent, imageBase64, mimeType } = req.body ?? {};
      if (typeof fileName !== 'string' || !fileName.trim()) {
        res.status(400).json({ error: 'fileName is required.' });
        return;
      }
      const chakra = await GeniusInsightsParser.parseReport({
        fileName: fileName.trim(),
        textContent: typeof textContent === 'string' ? textContent : undefined,
        imageBase64: typeof imageBase64 === 'string' ? imageBase64 : undefined,
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
      });
      res.json({ chakra });
    } catch (err) {
      res.status(422).json({ error: err instanceof Error ? err.message : 'Genius Insights parse failed.' });
    }
  });

  app.post('/api/engine/astrology', (req: Request, res: Response) => {
    try {
      const { birthDate, birthTime, latitude, longitude, timezoneOffset } = req.body ?? {};
      if (
        typeof birthDate !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) ||
        typeof birthTime !== 'string' ||
        !/^\d{2}:\d{2}(:\d{2})?$/.test(birthTime) ||
        typeof latitude !== 'number' ||
        latitude < -90 ||
        latitude > 90 ||
        typeof longitude !== 'number' ||
        longitude < -180 ||
        longitude > 180 ||
        typeof timezoneOffset !== 'number' ||
        timezoneOffset < -12 ||
        timezoneOffset > 14
      ) {
        res.status(400).json({ error: 'Invalid birth coordinates or date/time format.' });
        return;
      }

      const astrology = AstrologyEngine.calculateChart({
        birthDate,
        birthTime: birthTime.slice(0, 5),
        latitude,
        longitude,
        timezoneOffset,
      });

      res.json({ astrology });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Astrology calculation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/engine/compile-core', (req: Request, res: Response) => {
    try {
      const inputs = req.body?.inputs as SynthesisInputs | undefined;
      if (
        !inputs ||
        !inputs.face ||
        !inputs.palm ||
        !inputs.handwriting ||
        !inputs.astrology ||
        !inputs.voice ||
        !inputs.chakra
      ) {
        res.status(400).json({
          error: 'All 5 core skills plus Chakra status payload are required before compiling the locked report.',
        });
        return;
      }

      const result = FourBirdSynthesisEngine.compileLockedCore(inputs);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Core synthesis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/engine/phrase-report', async (req: Request, res: Response) => {
    try {
      const { clientName, gender, coreData, skillInputs, phrasingMode } = req.body ?? {};
      if (
        typeof clientName !== 'string' ||
        !clientName.trim() ||
        !['female', 'male', 'other'].includes(gender) ||
        !coreData ||
        typeof coreData !== 'object'
      ) {
        res.status(400).json({ error: 'Invalid locked core payload for report phrasing.' });
        return;
      }

      const mode = phrasingMode === 'deterministic' ? 'deterministic' : 'ai_hybrid';
      const phrasing =
        mode === 'ai_hybrid'
          ? await generatePersonalizedNarratives({
              clientName: clientName.trim(),
              gender,
              coreData: coreData as LockedCoreData,
              skillInputs:
                skillInputs && typeof skillInputs === 'object' ? skillInputs : undefined,
            })
          : buildDeterministicPhrasing(
              clientName.trim(),
              coreData as LockedCoreData,
              skillInputs && typeof skillInputs === 'object' ? skillInputs.notesBySkill : undefined
            );

      res.json({ phrasing });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Report narrative synthesis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/engine/process-and-generate', async (req: Request, res: Response) => {
    try {
      const {
        clientName,
        gender,
        birthDetails,
        inputs,
        notesBySkill,
        recomputeAstrology,
        phrasingMode,
      } = req.body ?? {};

      if (
        typeof clientName !== 'string' ||
        !clientName.trim() ||
        !['female', 'male', 'other'].includes(gender) ||
        !inputs ||
        typeof inputs !== 'object'
      ) {
        res.status(400).json({ error: 'Valid clientName, gender, and skill inputs are required.' });
        return;
      }

      let resolvedAstrology = inputs.astrology;
      if (
        (!resolvedAstrology || !resolvedAstrology.sunSign || recomputeAstrology) &&
        birthDetails &&
        typeof birthDetails.birthDate === 'string' &&
        typeof birthDetails.birthTime === 'string' &&
        typeof birthDetails.latitude === 'number' &&
        typeof birthDetails.longitude === 'number' &&
        typeof birthDetails.timezoneOffset === 'number'
      ) {
        resolvedAstrology = AstrologyEngine.calculateChart({
          birthDate: birthDetails.birthDate,
          birthTime: birthDetails.birthTime.slice(0, 5),
          latitude: birthDetails.latitude,
          longitude: birthDetails.longitude,
          timezoneOffset: birthDetails.timezoneOffset,
        });
      }

      if (!resolvedAstrology || !resolvedAstrology.sunSign) {
        res.status(400).json({ error: 'Birth details or computed Astrology chart are required.' });
        return;
      }

      const resolvedFace = inputs.face;
      const resolvedPalm = inputs.palm;
      const resolvedHandwriting = inputs.handwriting;

      if (!resolvedFace || !resolvedPalm || !resolvedHandwriting || !inputs.voice || !inputs.chakra) {
        res.status(400).json({ error: 'Face, Palm, Handwriting, Voice, and Chakra payloads are required.' });
        return;
      }

      const synthesisInputs: SynthesisInputs = {
        face: resolvedFace,
        palm: resolvedPalm,
        handwriting: resolvedHandwriting,
        astrology: resolvedAstrology,
        voice: inputs.voice,
        chakra: inputs.chakra,
      };

      const { coreData, integrityHash } = FourBirdSynthesisEngine.compileLockedCore(synthesisInputs);
      const safeNotes = notesBySkill && typeof notesBySkill === 'object' ? notesBySkill : undefined;
      const mode = phrasingMode === 'ai_hybrid' ? 'ai_hybrid' : 'deterministic';

      const phrasing =
        mode === 'ai_hybrid'
          ? await generatePersonalizedNarratives({
              clientName: clientName.trim(),
              gender,
              coreData,
              skillInputs: {
                face: resolvedFace,
                palm: resolvedPalm,
                handwriting: resolvedHandwriting,
                astrology: resolvedAstrology,
                voice: inputs.voice,
                chakra: inputs.chakra,
                notesBySkill: safeNotes,
              },
            })
          : buildDeterministicPhrasing(clientName.trim(), coreData, safeNotes);

      res.json({
        coreData,
        integrityHash,
        astrology: resolvedAstrology,
        resolvedSkills: {
          face: resolvedFace,
          palm: resolvedPalm,
          handwriting: resolvedHandwriting,
          astrology: resolvedAstrology,
          voice: inputs.voice,
          chakra: inputs.chakra,
        },
        extractedDrafts: {},
        phrasing,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Skill processing and report generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/skills/assist-image', async (req: Request, res: Response) => {
    try {
      const { skillId, imageBase64, mimeType } = req.body ?? {};
      const validSkills: VisionSkillId[] = ['face', 'palm', 'handwriting'];
      if (!validSkills.includes(skillId as VisionSkillId)) {
        res.status(400).json({ error: 'Valid skillId (face, palm, or handwriting) is required.' });
        return;
      }
      if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 50) {
        res.status(400).json({ error: 'Valid base64 image data is required for visual analysis.' });
        return;
      }
      const result = await analyzeModalityImage({
        skillId: skillId as VisionSkillId,
        imageBase64,
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/skills/assist-batch', async (req: Request, res: Response) => {
    try {
      const { images } = req.body ?? {};
      if (!Array.isArray(images) || images.length === 0) {
        res.status(400).json({ error: 'Provide a non-empty images array.' });
        return;
      }
      const validSkills: VisionSkillId[] = ['face', 'palm', 'handwriting'];
      const validItems = images.filter(
        (item): item is { skillId: VisionSkillId; imageBase64: string; mimeType?: string } =>
          Boolean(
            item &&
              validSkills.includes(item.skillId as VisionSkillId) &&
              typeof item.imageBase64 === 'string' &&
              item.imageBase64.trim().length >= 50
          )
      );
      if (validItems.length === 0) {
        res.status(400).json({ error: 'No valid modality images supplied in batch.' });
        return;
      }
      const settled = await Promise.allSettled(
        validItems.map((item) =>
          analyzeModalityImage({
            skillId: item.skillId,
            imageBase64: item.imageBase64,
            mimeType: typeof item.mimeType === 'string' ? item.mimeType : undefined,
          })
        )
      );
      const drafts: Record<string, unknown> = {};
      const errors: Record<string, string> = {};
      settled.forEach((outcome, idx) => {
        const sid = validItems[idx].skillId;
        if (outcome.status === 'fulfilled') {
          drafts[sid] = outcome.value;
        } else {
          errors[sid] =
            outcome.reason instanceof Error ? outcome.reason.message : 'Image analysis failed.';
        }
      });
      res.json({ drafts, errors, results: drafts });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Batch image analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/delivery/send-thank-you', async (req: Request, res: Response) => {
    try {
      const { toEmail, clientName } = req.body ?? {};
      if (
        typeof toEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail.trim()) ||
        typeof clientName !== 'string' ||
        !clientName.trim()
      ) {
        res.status(400).json({ error: 'Valid client email and name required.' });
        return;
      }

      const smtp = createSmtpTransporter();
      const bodyText = `Dear ${clientName.trim()},\n\nThank you for taking EKASA! Your inputs have been received and are being shared with our verification and assessment team. Your report is on the way and will be ready and shared soon with you.\n\nWarm regards,\nTeam Arch Point Wellness Pvt. Ltd. (EKASA)`;

      if (!smtp) {
        res.json({
          sent: false,
          smtpConfigured: false,
          message: 'Submission logged on Firebase. Configure SMTP environment secrets to auto-send Thank You emails.',
        });
        return;
      }

      const info = await smtp.transporter.sendMail({
        from: smtp.from,
        to: toEmail.trim(),
        subject: 'Thank you for taking EKASA — Arch Point Wellness Pvt. Ltd.',
        text: bodyText,
      });

      res.json({ sent: true, smtpConfigured: true, messageId: info.messageId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to send confirmation email.' });
    }
  });

  app.post('/api/delivery/send-invite-email', async (req: Request, res: Response) => {
    try {
      const { toEmail, clientName, inviteUrl } = req.body ?? {};
      if (
        typeof toEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail.trim()) ||
        typeof inviteUrl !== 'string' ||
        !inviteUrl.startsWith('http')
      ) {
        res.status(400).json({ error: 'Valid client email and invite URL are required.' });
        return;
      }

      const smtp = createSmtpTransporter();
      const greetingName = typeof clientName === 'string' && clientName.trim() ? clientName.trim() : 'Valued Client';
      const bodyText = `Dear ${greetingName},\n\nYou are invited to complete your EKASA Global intake form with Arch Point Wellness Pvt. Ltd.\n\nPlease open your secure personal form link below (valid for 10 minutes):\n${inviteUrl}\n\nOnce you submit your details and photos, our team will immediately receive them and prepare your EKASA Global Report.\n\nWarm regards,\nTeam Arch Point Wellness Pvt. Ltd. (EKASA)`;

      if (!smtp) {
        res.json({
          sent: false,
          smtpConfigured: false,
          message: 'Connect Google Gmail above or configure SMTP secrets to send invite emails automatically.',
        });
        return;
      }

      const info = await smtp.transporter.sendMail({
        from: smtp.from,
        to: toEmail.trim(),
        subject: 'Your 10-Minute EKASA Global Client Form Link — Arch Point Wellness Pvt. Ltd.',
        text: bodyText,
      });

      res.json({ sent: true, smtpConfigured: true, messageId: info.messageId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to send form invite email.' });
    }
  });

  app.post('/api/delivery/send-email', async (req: Request, res: Response) => {
    try {
      const { toEmail, clientName, clientCode, htmlContent, markdownContent, warmMessage } = req.body ?? {};
      if (
        typeof toEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail.trim()) ||
        typeof clientName !== 'string' ||
        typeof htmlContent !== 'string'
      ) {
        res.status(400).json({ error: 'Valid recipient email, clientName, and report HTML are required.' });
        return;
      }

      const smtp = createSmtpTransporter();
      if (!smtp) {
        res.json({
          sent: false,
          smtpConfigured: false,
          message:
            'SMTP secrets are not configured; use the Portal Gmail Send button or download the HTML/Markdown bundle.',
        });
        return;
      }

      const introText =
        typeof warmMessage === 'string' && warmMessage.trim()
          ? warmMessage.trim()
          : `Dear ${clientName.trim()},\n\nPlease find your finalized EKASA Global Advisory Report attached.\n\nWarm regards,\nTeam Arch Point Wellness Pvt. Ltd. (EKASA)`;

      const info = await smtp.transporter.sendMail({
        from: smtp.from,
        to: toEmail.trim(),
        subject: `EKASA Global Advisory Report — ${clientName.trim()} (${String(clientCode || '')})`,
        text: `${introText}\n\n${typeof markdownContent === 'string' ? markdownContent : ''}`,
        html: `<p style="font-family:sans-serif;white-space:pre-line;margin-bottom:18px;">${introText.replace(/</g, '&lt;')}</p>${htmlContent}`,
        attachments: [
          {
            filename: `EKASA_${clientName.trim().replace(/[^a-zA-Z0-9]+/g, '_')}_Report.html`,
            content: htmlContent,
            contentType: 'text/html',
          },
          ...(typeof markdownContent === 'string'
            ? [
                {
                  filename: `EKASA_${clientName.trim().replace(/[^a-zA-Z0-9]+/g, '_')}_Report.md`,
                  content: markdownContent,
                  contentType: 'text/markdown',
                },
              ]
            : []),
        ],
      });

      res.json({
        sent: true,
        smtpConfigured: true,
        messageId: info.messageId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'SMTP email delivery failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/media/proxy-fetch', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Invalid media URL.' });
        return;
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        res.status(400).json({ error: 'Only HTTP/HTTPS URLs are allowed.' });
        return;
      }
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
        host.endsWith('.internal') ||
        host.endsWith('.local')
      ) {
        res.status(403).json({ error: 'Private or internal network URLs are not allowed.' });
        return;
      }

      const upstream = await fetch(parsed.toString(), {
        redirect: 'follow',
        headers: { 'User-Agent': 'EKASA-Global-SheetSync/1.0' },
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Unable to fetch remote file (${upstream.status}).` });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > 8 * 1024 * 1024) {
        res.status(413).json({ error: 'Remote file exceeds 8 MB limit.' });
        return;
      }
      const base64 = Buffer.from(arrayBuf).toString('base64');
      const urlName = decodeURIComponent(parsed.pathname.split('/').pop() || 'sheet-attachment');
      res.json({
        base64,
        mimeType: contentType.split(';')[0].trim(),
        fileName: urlName || 'sheet-attachment',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Media proxy fetch failed.' });
    }
  });

  app.post('/api/sheets/fetch-public', async (req: Request, res: Response) => {
    try {
      const urlOrId = typeof req.body?.urlOrId === 'string' ? req.body.urlOrId.trim() : '';
      const gid = typeof req.body?.gid === 'string' ? req.body.gid.trim() : undefined;
      const sheetName =
        typeof req.body?.sheetName === 'string' ? req.body.sheetName.trim() : undefined;

      if (!urlOrId) {
        res.status(400).json({
          error: 'Paste a public Google Sheets URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
        });
        return;
      }

      const result = await fetchPublicGoogleSheet(urlOrId, { gid, sheetName });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to fetch public Google Sheet.',
      });
    }
  });

  app.post('/api/search/semantic-match', async (req: Request, res: Response) => {
    try {
      const { query, mediaBase64, mediaMimeType, candidates, topK } = req.body ?? {};
      if (!Array.isArray(candidates)) {
        res.status(400).json({ error: 'Provide a candidates array to match against.' });
        return;
      }
      const result = await rankCandidatesByEmbedding({
        query: typeof query === 'string' ? query : undefined,
        mediaBase64: typeof mediaBase64 === 'string' ? mediaBase64 : undefined,
        mediaMimeType: typeof mediaMimeType === 'string' ? mediaMimeType : undefined,
        candidates,
        topK: typeof topK === 'number' ? topK : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Semantic matching failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/docs/analyze', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data, question } = req.body ?? {};
      if (typeof fileName !== 'string' || !fileName.trim()) {
        res.status(400).json({ error: 'fileName is required.' });
        return;
      }
      if (typeof base64Data !== 'string' || base64Data.trim().length < 16) {
        res.status(400).json({ error: 'Uploaded file content (base64Data) is required.' });
        return;
      }
      const result = await analyzeUploadedDocument({
        fileName,
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
        base64Data,
        question: typeof question === 'string' ? question : undefined,
      });
      res.json(result);
    } catch (err) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : err instanceof Error && /unsupported file|exceeds|empty/i.test(err.message)
            ? 400
            : 500;
      const message = err instanceof Error ? err.message : 'Document analysis failed.';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/decisions/triage', async (req: Request, res: Response) => {
    try {
      const { dossier, notes, attachmentBase64, attachmentMimeType } = req.body ?? {};
      const result = await evaluateDossierDecision({
        dossier: dossier && typeof dossier === 'object' ? dossier : undefined,
        notes: typeof notes === 'string' ? notes : undefined,
        attachmentBase64: typeof attachmentBase64 === 'string' ? attachmentBase64 : undefined,
        attachmentMimeType: typeof attachmentMimeType === 'string' ? attachmentMimeType : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Decision triage failed.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EKASA Global server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EKASA Global server:', err);
  process.exit(1);
});

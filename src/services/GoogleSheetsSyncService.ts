import { getCachedWorkspaceAccessToken, signInWithGoogleWorkspace } from './firebase';
import { ApiClient } from './ApiClient';
import { AudioAnalyzer } from './AudioAnalyzer';
import { AssessmentRepository } from './AssessmentRepository';
import { compressImageFile } from '../utils/imageCompression';
import { deriveAstrologyAlignedDrafts } from '../utils/modalityDefaults';
import type {
  AssessmentMediaRecord,
  ChakraData,
  ClientAssessment,
  FaceReadingData,
  HandwritingData,
  LockedReportDocument,
  PalmReadingData,
  PaymentStatus,
  SkillVerificationRecord,
  TeamMember,
  VoiceAcousticData,
} from '../types/ekasa';

export type ModalityExtractionState = 'extracted' | 'chart_baseline' | 'error' | 'missing';

export interface RowExtractionSummary {
  face: ModalityExtractionState;
  palm: ModalityExtractionState;
  handwriting: ModalityExtractionState;
  voice: ModalityExtractionState;
  chakra: ModalityExtractionState;
  reportGenerated?: boolean;
  birdCombination?: string;
  iaces?: { iq: number; aq: number; cq: number; eq: number };
  phrasingMode?: 'ai_hybrid' | 'deterministic' | 'edited';
  updatedAt?: string;
}

export interface SpreadsheetListItem {
  id: string;
  name: string;
  modifiedTime?: string;
}

export type SheetMappedField =
  | 'clientName'
  | 'clientEmail'
  | 'clientPhone'
  | 'gender'
  | 'birthDate'
  | 'birthTime'
  | 'birthPlace'
  | 'anniversaryDate'
  | 'paymentStatus'
  | 'paymentRef'
  | 'faceUrl'
  | 'palmFrontUrl'
  | 'palmSecondaryUrl'
  | 'handwritingUrl'
  | 'voiceUrl'
  | 'geniusInsightsUrl';

export type SheetColumnMapping = Partial<Record<SheetMappedField, number>>;

export interface ParsedSheetClientRow {
  rowNumber: number;
  rowKey: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  gender: 'female' | 'male' | 'other';
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  anniversaryDate: string;
  paymentStatus: PaymentStatus;
  paymentRef: string;
  faceUrl: string;
  palmFrontUrl: string;
  palmSecondaryUrl: string;
  handwritingUrl: string;
  voiceUrl: string;
  geniusInsightsUrl: string;
  rawValues: string[];
}

export const SHEET_FIELD_LABELS: Array<{ key: SheetMappedField; label: string; required?: boolean }> = [
  { key: 'clientName', label: 'Client Full Name', required: true },
  { key: 'clientEmail', label: 'Email Address' },
  { key: 'clientPhone', label: 'Phone / WhatsApp' },
  { key: 'gender', label: 'Gender' },
  { key: 'birthDate', label: 'Date of Birth (DOB)' },
  { key: 'birthTime', label: 'Time of Birth (TOB)' },
  { key: 'birthPlace', label: 'Place of Birth (City/State/Country)' },
  { key: 'anniversaryDate', label: 'Anniversary Date' },
  { key: 'paymentStatus', label: 'Payment Status' },
  { key: 'paymentRef', label: 'Payment Ref / UTR' },
  { key: 'faceUrl', label: 'Face Portrait Image URL' },
  { key: 'palmFrontUrl', label: 'Right / Primary Palm Image URL' },
  { key: 'palmSecondaryUrl', label: 'Left / Secondary Palm Image URL' },
  { key: 'handwritingUrl', label: 'Handwriting Sample Image URL' },
  { key: 'voiceUrl', label: 'Voice Audio URL' },
  { key: 'geniusInsightsUrl', label: 'Genius Insights / Chakra URL' },
];

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  const cleanId = trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
  return cleanId.length >= 16 ? cleanId : '';
}

export function extractMediaRefs(cellValue: string): string[] {
  if (!cellValue || !cellValue.trim()) return [];
  // Google Forms separates multiple uploaded file links with ", " or newlines
  const parts = cellValue
    .split(/[\n,]+/)
    .map((p) => p.trim())
    .filter((p) => /^https?:\/\//i.test(p) || /^data:image\//i.test(p));
  return parts;
}

export function extractDriveFileId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const patterns = [
    /[?&]id=([a-zA-Z0-9_-]{15,})/,
    /\/file\/d\/([a-zA-Z0-9_-]{15,})/,
    /\/d\/([a-zA-Z0-9_-]{15,})/,
    /uc\?.*id=([a-zA-Z0-9_-]{15,})/,
  ];
  for (const regex of patterns) {
    const m = trimmed.match(regex);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function normalizeBirthDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '1995-01-01';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const yyyy = dmy[3];
    // Assume DD/MM/YYYY unless second segment > 12 (US MM/DD/YYYY)
    let dd = p1;
    let mm = p2;
    if (p2 > 12 && p1 <= 12) {
      mm = p1;
      dd = p2;
    }
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return '1995-01-01';
}

export function normalizeBirthTime(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '09:00';
  const ampm = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampm) {
    let hh = Number(ampm[1]);
    const mm = Number(ampm[2]);
    const mer = ampm[3].toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return `${String(Math.min(23, hh)).padStart(2, '0')}:${String(Math.min(59, mm)).padStart(2, '0')}`;
  }
  const h24 = trimmed.match(/(\d{1,2}):(\d{2})/);
  if (h24) {
    const hh = Math.min(23, Number(h24[1]));
    const mm = Math.min(59, Number(h24[2]));
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return '09:00';
}

export function normalizeGender(raw: string): 'female' | 'male' | 'other' {
  const v = raw.trim().toLowerCase();
  if (v === 'm' || v.startsWith('male') || v.includes('man') || v.includes('boy')) return 'male';
  if (v === 'f' || v.startsWith('female') || v.includes('woman') || v.includes('girl')) return 'female';
  return v ? 'other' : 'female';
}

export function normalizePaymentStatus(raw: string): PaymentStatus {
  const v = raw.trim().toLowerCase();
  if (v.includes('verif') || v.includes('confirm') || v.includes('approv')) return 'verified';
  if (v.includes('paid') || v.includes('done') || v.includes('yes') || v.includes('success')) return 'paid';
  return 'pending';
}

export function buildSheetRowKey(clientName: string, birthDate: string, clientEmail: string): string {
  const emailPart = clientEmail.trim().toLowerCase();
  const namePart = clientName.trim().toLowerCase().replace(/\s+/g, ' ');
  return emailPart ? `${emailPart}|${birthDate}` : `${namePart}|${birthDate}`;
}

export function findDuplicateAssessment(
  row: ParsedSheetClientRow,
  existingAssessments: ClientAssessment[]
): { assessment: ClientAssessment; reason: string } | null {
  const rowEmail = row.clientEmail.trim().toLowerCase();
  const rowPhoneDigits = row.clientPhone.replace(/\D/g, '').slice(-10);
  const rowName = row.clientName.trim().toLowerCase().replace(/\s+/g, ' ');

  for (const a of existingAssessments) {
    const aEmail = (a.clientEmail || '').trim().toLowerCase();
    const aPhoneDigits = (a.clientPhone || '').replace(/\D/g, '').slice(-10);
    const aName = a.clientName.trim().toLowerCase().replace(/\s+/g, ' ');

    if (rowEmail && aEmail && aEmail === rowEmail) {
      return { assessment: a, reason: 'Email match' };
    }
    if (rowPhoneDigits.length >= 10 && aPhoneDigits.length >= 10 && rowPhoneDigits === aPhoneDigits) {
      return { assessment: a, reason: 'Phone match' };
    }
    if (aName === rowName && a.birthDate === row.birthDate) {
      return { assessment: a, reason: 'Name & DOB match' };
    }
  }
  return null;
}

export function isRowAlreadyInCRM(row: ParsedSheetClientRow, existingAssessments: ClientAssessment[]): boolean {
  return Boolean(findDuplicateAssessment(row, existingAssessments));
}

export function autoDetectColumnMapping(headers: string[]): SheetColumnMapping {
  const mapping: SheetColumnMapping = {};
  const usedCols = new Set<number>();

  const normalized = headers.map((h) => h.trim().toLowerCase());

  const rules: Array<{ field: SheetMappedField; patterns: RegExp[] }> = [
    { field: 'clientName', patterns: [/client\s*name/, /full\s*name/, /^name$/, /your\s*name/, /candidate/] },
    { field: 'clientEmail', patterns: [/email/, /e-mail/, /gmail/] },
    { field: 'clientPhone', patterns: [/whatsapp/, /phone/, /mobile/, /contact\s*num/] },
    { field: 'gender', patterns: [/gender/, /^sex$/] },
    { field: 'birthDate', patterns: [/date\s*of\s*birth/, /^dob$/, /birth\s*date/, /birthday/] },
    { field: 'birthTime', patterns: [/time\s*of\s*birth/, /^tob$/, /birth\s*time/] },
    { field: 'birthPlace', patterns: [/place\s*of\s*birth/, /^pob$/, /birth\s*place/, /birth\s*city/, /^city$/] },
    { field: 'anniversaryDate', patterns: [/anniversary/, /marriage\s*date/] },
    { field: 'paymentStatus', patterns: [/payment\s*status/, /^payment$/] },
    { field: 'paymentRef', patterns: [/payment\s*ref/, /transaction/, /^utr$/, /upi\s*ref/, /receipt/] },
    { field: 'faceUrl', patterns: [/face/, /portrait/, /selfie/, /headshot/] },
    { field: 'palmFrontUrl', patterns: [/right\s*palm/, /front\s*palm/, /dominant\s*palm/, /^palm(\s*photo|\s*image|\s*scan)?$/] },
    { field: 'palmSecondaryUrl', patterns: [/left\s*palm/, /secondary\s*palm/, /second\s*palm/, /other\s*palm/] },
    { field: 'handwritingUrl', patterns: [/handwriting/, /writing\s*sample/, /hand\s*writing/, /signature/] },
    { field: 'voiceUrl', patterns: [/voice/, /audio/, /speech/, /recording/] },
    { field: 'geniusInsightsUrl', patterns: [/genius/, /chakra/, /bio[\s-]*scan/] },
  ];

  for (const rule of rules) {
    for (const pat of rule.patterns) {
      const idx = normalized.findIndex((h, colIdx) => !usedCols.has(colIdx) && pat.test(h));
      if (idx >= 0) {
        mapping[rule.field] = idx;
        usedCols.add(idx);
        break;
      }
    }
  }

  return mapping;
}

export function parseRowsWithMapping(
  rawRows: string[][],
  mapping: SheetColumnMapping
): ParsedSheetClientRow[] {
  const getCell = (row: string[], field: SheetMappedField): string => {
    const idx = mapping[field];
    if (idx === undefined || idx < 0) return '';
    return String(row[idx] ?? '').trim();
  };

  const results: ParsedSheetClientRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.every((c) => !String(c ?? '').trim())) continue;

    const clientName = getCell(row, 'clientName');
    const clientEmail = getCell(row, 'clientEmail');
    if (!clientName && !clientEmail) continue;

    const birthDate = normalizeBirthDate(getCell(row, 'birthDate'));
    const birthTime = normalizeBirthTime(getCell(row, 'birthTime'));
    const birthPlace = getCell(row, 'birthPlace') || 'Jaipur, India';
    const annRaw = getCell(row, 'anniversaryDate');

    // If a Google Form palm question holds 2 comma-separated URLs and secondary palm is empty, split cleanly
    const palmFrontCell = getCell(row, 'palmFrontUrl');
    const palmSecCell = getCell(row, 'palmSecondaryUrl');
    const palmFrontRefs = extractMediaRefs(palmFrontCell);
    const palmSecRefs = extractMediaRefs(palmSecCell);

    const primaryPalm = palmFrontRefs[0] || '';
    const secondaryPalm = palmSecRefs[0] || palmFrontRefs[1] || '';

    const resolvedName = clientName || clientEmail.split('@')[0] || `Sheet Client ${i + 2}`;

    results.push({
      rowNumber: i + 2,
      rowKey: buildSheetRowKey(resolvedName, birthDate, clientEmail),
      clientName: resolvedName,
      clientEmail,
      clientPhone: getCell(row, 'clientPhone'),
      gender: normalizeGender(getCell(row, 'gender')),
      birthDate,
      birthTime,
      birthPlace,
      anniversaryDate: annRaw ? normalizeBirthDate(annRaw) : '',
      paymentStatus: normalizePaymentStatus(getCell(row, 'paymentStatus')),
      paymentRef: getCell(row, 'paymentRef'),
      faceUrl: extractMediaRefs(getCell(row, 'faceUrl'))[0] || '',
      palmFrontUrl: primaryPalm,
      palmSecondaryUrl: secondaryPalm,
      handwritingUrl: extractMediaRefs(getCell(row, 'handwritingUrl'))[0] || '',
      voiceUrl: extractMediaRefs(getCell(row, 'voiceUrl'))[0] || '',
      geniusInsightsUrl: extractMediaRefs(getCell(row, 'geniusInsightsUrl'))[0] || '',
      rawValues: row,
    });
  }

  return results;
}

export function parseLocalCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const text = csvText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) matrix.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) matrix.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) matrix.push(row);
  }
  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0];
  const rows = matrix.slice(1).map((r) => headers.map((_, idx) => (r[idx] ?? '').trim()));
  return { headers, rows };
}

export function exportAssessmentsToCsv(
  assessments: ClientAssessment[],
  reportsById?: Record<string, LockedReportDocument | null | undefined>
): string {
  const cols = [
    'Client Code',
    'Client Name',
    'Email',
    'Phone',
    'Gender',
    'Birth Date',
    'Birth Time',
    'Birth Place',
    'Inner Bird',
    'Outer Bird',
    'Bird Combination',
    'IS (Intellectual)',
    'AS (Adversity)',
    'CS (Creative)',
    'ES (Emotional)',
    'Left Brain %',
    'Right Brain %',
    'Hemisphere',
    'VAK Primary',
    'Learner Pattern',
    'Sun Sign',
    'Moon Sign',
    'Ascendant',
    'Life Path',
    'Report Narrative Mode',
    'Payment Status',
    'Payment Ref',
    'Department',
    'Tags',
    'Stage',
    'Onboarding Verified',
    'Skills Confirmed',
    'Delivery Status',
    'Core Hash',
    'Report Generated At',
  ];
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [cols.map(esc).join(',')];
  for (const a of assessments) {
    const rep = reportsById?.[a.id] || null;
    const cd = rep?.coreData;
    const phr = rep?.phrasing;
    lines.push(
      [
        a.clientCode,
        a.clientName,
        a.clientEmail || '',
        a.clientPhone || '',
        a.gender,
        a.birthDate,
        a.birthTime,
        a.birthPlace,
        cd?.innerBird || '',
        cd?.outerBird || '',
        cd?.birdCombinationLabel || '',
        cd?.iaceq?.iq ?? '',
        cd?.iaceq?.aq ?? '',
        cd?.iaceq?.cq ?? '',
        cd?.iaceq?.eq ?? '',
        cd?.brainDominance?.leftBrainPct ?? '',
        cd?.brainDominance?.rightBrainPct ?? '',
        cd?.brainDominance?.dominantHemisphere || '',
        cd?.vak?.primaryModality || '',
        cd?.learnerPattern?.primaryPattern || '',
        cd?.astrologySummary?.sunSign || '',
        cd?.astrologySummary?.moonSign || '',
        cd?.astrologySummary?.ascendantSign || '',
        cd?.numerology?.lifePathNumber ?? '',
        phr?.phrasingMode || (phr ? 'deterministic' : ''),
        a.paymentStatus || 'pending',
        a.paymentRef || '',
        a.department || '',
        (a.tags || []).join('; '),
        a.stage,
        a.onboardingVerified ? 'Yes' : 'No',
        a.skillsConfirmedCount,
        a.deliveryStatus || '',
        a.coreHash || '',
        a.reportGeneratedAt || '',
      ]
        .map(esc)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

async function downloadFileFromUrlOrDrive(
  url: string,
  accessToken: string | null,
  fallbackBaseName: string
): Promise<{ blob: Blob; fileName: string; mimeType: string } | null> {
  if (!url) return null;

  if (url.startsWith('data:')) {
    const res = await fetch(url);
    const blob = await res.blob();
    return {
      blob,
      fileName: `${fallbackBaseName}.jpg`,
      mimeType: blob.type || 'image/jpeg',
    };
  }

  const driveId = extractDriveFileId(url);
  if (driveId && accessToken) {
    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,mimeType`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { name?: string; mimeType?: string };
        const mediaRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (mediaRes.ok) {
          const blob = await mediaRes.blob();
          return {
            blob,
            fileName: meta.name || fallbackBaseName,
            mimeType: meta.mimeType || blob.type || 'application/octet-stream',
          };
        }
      }
    } catch {
      // Fall through to public download proxy
    }
  }

  // Public Google Drive direct download URL or regular HTTPS URL via SSRF-safe server proxy
  const targetUrl = driveId
    ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`
    : url;

  const proxied = await ApiClient.proxyFetchExternalMedia(targetUrl);
  if (proxied.mimeType.includes('text/html')) {
    throw new Error('Linked file is private or returned HTML instead of a media attachment.');
  }
  const byteChars = atob(proxied.base64);
  const byteArr = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteArr[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([byteArr], { type: proxied.mimeType });
  return {
    blob,
    fileName: proxied.fileName || fallbackBaseName,
    mimeType: proxied.mimeType,
  };
}

export class GoogleSheetsSyncService {
  public static async ensureSheetsToken(forcePrompt = false): Promise<string> {
    let token = !forcePrompt ? getCachedWorkspaceAccessToken() : null;
    if (!token) {
      const res = await signInWithGoogleWorkspace();
      token = res.accessToken;
    }
    if (!token) {
      throw new Error('Google Sheets & Drive permission is required. Click "Connect Google Sheets & Drive".');
    }
    return token;
  }

  public static async listSpreadsheets(accessToken: string): Promise<SpreadsheetListItem[]> {
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,modifiedTime)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error('REAUTH_REQUIRED');
    }
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Unable to list Google Sheets (${res.status}): ${msg}`);
    }
    const json = (await res.json()) as { files?: SpreadsheetListItem[] };
    return json.files || [];
  }

  public static async getSpreadsheetMetadata(
    spreadsheetId: string,
    accessToken: string
  ): Promise<{ title: string; tabs: string[] }> {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error('REAUTH_REQUIRED');
    }
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Unable to open spreadsheet (${res.status}): ${msg}`);
    }
    const json = (await res.json()) as {
      properties?: { title?: string };
      sheets?: Array<{ properties?: { title?: string } }>;
    };
    const tabs = (json.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean);
    return {
      title: json.properties?.title || 'Connected Google Sheet',
      tabs: tabs.length > 0 ? tabs : ['Sheet1'],
    };
  }

  public static async fetchSheetValues(
    spreadsheetId: string,
    tabName: string,
    accessToken: string
  ): Promise<{ headers: string[]; rows: string[][] }> {
    const range = `'${tabName.replace(/'/g, "''")}'!A1:Z500`;
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error('REAUTH_REQUIRED');
    }
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Failed to fetch sheet rows (${res.status}): ${msg}`);
    }
    const json = (await res.json()) as { values?: string[][] };
    const allValues = json.values || [];
    if (allValues.length === 0) {
      return { headers: [], rows: [] };
    }
    const headers = allValues[0].map((cell) => String(cell ?? '').trim());
    const rows = allValues.slice(1).map((r) => headers.map((_, idx) => String(r[idx] ?? '').trim()));
    return { headers, rows };
  }

  public static async importClientRowIntoCRM(
    row: ParsedSheetClientRow,
    actor: TeamMember,
    accessToken: string | null,
    options?: {
      autoOnboard?: boolean;
      generateReport?: boolean;
      phrasingMode?: 'ai_hybrid' | 'deterministic';
      onProgress?: (statusText: string) => void;
    }
  ): Promise<{
    assessmentId: string;
    clientName: string;
    mediaCount: number;
    extractionSummary: RowExtractionSummary;
  }> {
    const report = (msg: string) => {
      if (options?.onProgress) options.onProgress(msg);
    };

    // 1. Auto-detect Place of Birth lat/lng/timezone
    report(`Resolving Place of Birth for ${row.clientName}...`);
    let resolvedPlace = {
      birthPlace: row.birthPlace || 'Jaipur, India',
      latitude: 26.9124,
      longitude: 75.7873,
      timezoneOffset: 5.5,
    };
    try {
      const geo = await ApiClient.resolveBirthPlace(resolvedPlace.birthPlace, row.birthDate);
      if (geo.primary) {
        resolvedPlace = {
          birthPlace: geo.primary.placeLabel,
          latitude: geo.primary.latitude,
          longitude: geo.primary.longitude,
          timezoneOffset: geo.primary.timezoneOffset,
        };
      }
    } catch {
      // Fallback to default coordinates if offline geocoding fails
    }

    // 2. Deterministic M2-M5 Astrology & Numerology
    report(`Computing M2–M5 horoscope & numerology for ${row.clientName}...`);
    const astrologyData = await ApiClient.calculateAstrology({
      birthDate: row.birthDate,
      birthTime: row.birthTime,
      latitude: resolvedPlace.latitude,
      longitude: resolvedPlace.longitude,
      timezoneOffset: resolvedPlace.timezoneOffset,
    });

    // 3. Download & compress Google Drive / Sheet Images
    const mediaAttachments: Omit<AssessmentMediaRecord, 'uploadedAt'>[] = [];

    const fetchAndCompressImageSlot = async (
      url: string,
      mediaId: 'face' | 'palm_front' | 'palm_secondary' | 'handwriting',
      label: string
    ) => {
      if (!url) return null;
      report(`Fetching ${label} from Google Drive for ${row.clientName}...`);
      try {
        const downloaded = await downloadFileFromUrlOrDrive(url, accessToken, mediaId);
        if (!downloaded) return null;
        if (!downloaded.mimeType.startsWith('image/') && !/\.(jpe?g|png|webp|gif|heic)$/i.test(downloaded.fileName)) {
          return null;
        }
        const fileObj = new File([downloaded.blob], downloaded.fileName, {
          type: downloaded.mimeType || 'image/jpeg',
        });
        const compressed = await compressImageFile(fileObj, 960, 0.8);
        mediaAttachments.push({
          mediaId,
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          dataUrl: compressed.dataUrl,
        });
        return compressed;
      } catch {
        return null;
      }
    };

    const faceImg = await fetchAndCompressImageSlot(row.faceUrl, 'face', 'Face Photo');
    const palmFrontImg = await fetchAndCompressImageSlot(row.palmFrontUrl, 'palm_front', 'Primary Palm');
    const palmSecondaryImg = await fetchAndCompressImageSlot(row.palmSecondaryUrl, 'palm_secondary', 'Secondary Palm');
    const handwritingImg = await fetchAndCompressImageSlot(row.handwritingUrl, 'handwriting', 'Handwriting');

    // 5. Voice Acoustics (M9)
    let voiceData: VoiceAcousticData = {
      durationSeconds: 0,
      pitchHzMean: 185,
      pitchHzStd: 18.5,
      pitchHzMin: 145,
      pitchHzMax: 230,
      energyRms: 0.045,
      pauseRatio: 0.28,
      onsetRatePerSec: 3.1,
      spectralCentroidHz: 1420,
      vocalProfileLabel: 'Pending audio sample verification',
      primaryTemperamentSignal: astrologyData.primaryTemperamentSignal,
    };
    let voiceNote = 'Imported from Google Sheet; no voice recording link found.';
    if (row.voiceUrl) {
      report(`Analyzing Voice recording for ${row.clientName}...`);
      try {
        const dlVoice = await downloadFileFromUrlOrDrive(row.voiceUrl, accessToken, 'voice-sample.wav');
        if (dlVoice) {
          voiceData = await AudioAnalyzer.analyzeAudioBlob(dlVoice.blob);
          voiceNote = `Extracted from Drive audio "${dlVoice.fileName}" (${voiceData.durationSeconds}s, ${voiceData.pitchHzMean} Hz).`;
        }
      } catch {
        voiceNote = `Voice link referenced (${row.voiceUrl}); manual audio upload optional in Workbench.`;
      }
    }

    // 6. Genius Insights / Chakra Scan
    let chakraDraft: ChakraData = {
      provided: false,
      notes: 'Awaiting Genius Insights Chakra scan report (Section 13 placeholder).',
    };
    if (row.geniusInsightsUrl) {
      report(`Parsing Genius Insights scan for ${row.clientName}...`);
      try {
        const dlGenius = await downloadFileFromUrlOrDrive(
          row.geniusInsightsUrl,
          accessToken,
          'genius-insights'
        );
        if (dlGenius) {
          const isImg =
            dlGenius.mimeType.startsWith('image/') ||
            /\.(jpe?g|png|webp)$/i.test(dlGenius.fileName);
          if (isImg) {
            const fileObj = new File([dlGenius.blob], dlGenius.fileName, { type: dlGenius.mimeType });
            const compressed = await compressImageFile(fileObj, 960, 0.8);
            mediaAttachments.push({
              mediaId: 'genius_insights',
              fileName: compressed.fileName,
              mimeType: compressed.mimeType,
              dataUrl: compressed.dataUrl,
            });
            chakraDraft = await ApiClient.parseGeniusInsightsReport({
              fileName: compressed.fileName,
              imageBase64: compressed.base64,
              mimeType: compressed.mimeType,
            });
          } else {
            const textContent = await dlGenius.blob.text();
            chakraDraft = await ApiClient.parseGeniusInsightsReport({
              fileName: dlGenius.fileName,
              textContent: textContent.slice(0, 45000),
            });
          }
          voiceData.geniusInsightsFileName = dlGenius.fileName;
        }
      } catch {
        chakraDraft = {
          provided: false,
          notes: `Genius Insights link imported from sheet; review in Workbench.`,
        };
      }
    }

    const fallbackDrafts = deriveAstrologyAlignedDrafts(astrologyData);
    let faceDraft: FaceReadingData = fallbackDrafts.face;
    let palmDraft: PalmReadingData = fallbackDrafts.palm;
    let hwDraft: HandwritingData = fallbackDrafts.handwriting;
    let faceNote = faceDraft.ambiguityFlag || 'No face photo found; chart-aligned provisional baseline used.';
    let palmNote = palmDraft.ambiguityFlag || 'No palm photo found; chart-aligned provisional baseline used.';
    let hwNote = hwDraft.ambiguityFlag || 'No handwriting photo found; chart-aligned provisional baseline used.';

    if (faceImg) {
      report(`Analyzing face features for ${row.clientName}...`);
      try {
        const res = await ApiClient.analyzeModalityImage({
          skillId: 'face',
          imageBase64: faceImg.base64,
          mimeType: faceImg.mimeType,
        });
        faceDraft = res.structuredDraft as FaceReadingData;
        faceNote = `Extracted from Face photo: ${res.practitionerNote}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Vision analysis failed.';
        faceDraft = { ...fallbackDrafts.face, ambiguityFlag: `Face extraction error: ${msg}` };
        faceNote = `Face photo attached, but analysis failed (${msg}). Using chart-aligned baseline pending review.`;
      }
    }

    const palmCandidate = palmFrontImg || palmSecondaryImg;
    if (palmCandidate) {
      report(`Analyzing palm features for ${row.clientName}...`);
      try {
        const res = await ApiClient.analyzeModalityImage({
          skillId: 'palm',
          imageBase64: palmCandidate.base64,
          mimeType: palmCandidate.mimeType,
        });
        palmDraft = res.structuredDraft as PalmReadingData;
        palmNote = `Extracted from Palm photo: ${res.practitionerNote}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Vision analysis failed.';
        palmDraft = { ...fallbackDrafts.palm, ambiguityFlag: `Palm extraction error: ${msg}` };
        palmNote = `Palm photo attached, but analysis failed (${msg}). Using chart-aligned baseline pending review.`;
      }
    }

    if (handwritingImg) {
      report(`Analyzing handwriting features for ${row.clientName}...`);
      try {
        const res = await ApiClient.analyzeModalityImage({
          skillId: 'handwriting',
          imageBase64: handwritingImg.base64,
          mimeType: handwritingImg.mimeType,
        });
        hwDraft = res.structuredDraft as HandwritingData;
        hwNote = `Extracted from Handwriting photo: ${res.practitionerNote}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Vision analysis failed.';
        hwDraft = { ...fallbackDrafts.handwriting, ambiguityFlag: `Handwriting extraction error: ${msg}` };
        hwNote = `Handwriting photo attached, but analysis failed (${msg}). Using chart-aligned baseline pending review.`;
      }
    }

    const drafts: SkillVerificationRecord[] = [
      {
        skillId: 'face',
        status: 'draft',
        structuredData: faceDraft as unknown as Record<string, unknown>,
        verifiedNotes: faceNote,
        confirmedByUid: '',
        confirmedByName: '',
      },
      {
        skillId: 'palm',
        status: 'draft',
        structuredData: palmDraft as unknown as Record<string, unknown>,
        verifiedNotes: palmNote,
        confirmedByUid: '',
        confirmedByName: '',
      },
      {
        skillId: 'handwriting',
        status: 'draft',
        structuredData: hwDraft as unknown as Record<string, unknown>,
        verifiedNotes: hwNote,
        confirmedByUid: '',
        confirmedByName: '',
      },
      {
        skillId: 'astrology',
        status: 'draft',
        structuredData: astrologyData as unknown as Record<string, unknown>,
        verifiedNotes: `Computed M2–M5 chart: Sun ${astrologyData.sunSign}, Moon ${astrologyData.moonSign}, Ascendant ${astrologyData.ascendantSign} (${astrologyData.nakshatra}).`,
        confirmedByUid: '',
        confirmedByName: '',
      },
      {
        skillId: 'voice',
        status: 'draft',
        structuredData: voiceData as unknown as Record<string, unknown>,
        verifiedNotes: voiceNote,
        confirmedByUid: '',
        confirmedByName: '',
      },
      {
        skillId: 'chakra',
        status: 'draft',
        structuredData: chakraDraft as unknown as Record<string, unknown>,
        verifiedNotes: chakraDraft.notes,
        confirmedByUid: '',
        confirmedByName: '',
      },
    ];

    report(`Saving ${row.clientName} details & ${mediaAttachments.length} images to CRM...`);
    const created = await AssessmentRepository.submitClientSelfIntake(
      {
        clientName: row.clientName,
        clientEmail: row.clientEmail,
        clientPhone: row.clientPhone,
        gender: row.gender,
        birthDate: row.birthDate,
        anniversaryDate: row.anniversaryDate,
        birthTime: row.birthTime,
        birthPlace: resolvedPlace.birthPlace,
        latitude: resolvedPlace.latitude,
        longitude: resolvedPlace.longitude,
        timezoneOffset: resolvedPlace.timezoneOffset,
      },
      drafts,
      actor,
      { mediaAttachments }
    );

    if (options?.autoOnboard || row.paymentStatus === 'verified' || row.paymentStatus === 'paid' || row.paymentRef) {
      const assignedCode = `APW-EKS-${new Date().getFullYear()}-${created.id.slice(-5).toUpperCase()}`;
      await AssessmentRepository.verifyOnboardingAndPayment(
        created.id,
        {
          clientCode: options?.autoOnboard ? assignedCode : 'PENDING',
          paymentStatus: row.paymentStatus === 'verified' ? 'verified' : row.paymentStatus === 'paid' ? 'paid' : options?.autoOnboard ? 'verified' : 'pending',
          paymentRef: row.paymentRef || (options?.autoOnboard ? 'Google Sheet Auto-Sync' : ''),
          onboardingVerified: Boolean(options?.autoOnboard),
          assignedCounsellorUid: actor.uid,
          clientEmail: row.clientEmail,
          clientPhone: row.clientPhone,
          anniversaryDate: row.anniversaryDate,
        },
        actor
      );
    }

    let faceState: ModalityExtractionState = faceImg ? 'chart_baseline' : 'missing';
    let palmState: ModalityExtractionState = palmCandidate ? 'chart_baseline' : 'missing';
    let hwState: ModalityExtractionState = handwritingImg ? 'chart_baseline' : 'missing';
    const voiceState: ModalityExtractionState =
      voiceData.durationSeconds > 0 ? 'extracted' : row.voiceUrl ? 'error' : 'missing';
    const chakraState: ModalityExtractionState = chakraDraft.provided
      ? 'extracted'
      : row.geniusInsightsUrl
        ? 'error'
        : 'missing';

    if (faceImg) {
      faceState = faceNote.startsWith('Auto-extracted') ? 'extracted' : 'error';
    }
    if (palmCandidate) {
      palmState = palmNote.startsWith('Auto-extracted') ? 'extracted' : 'error';
    }
    if (handwritingImg) {
      hwState = hwNote.startsWith('Auto-extracted') ? 'extracted' : 'error';
    }

    const extractionSummary: RowExtractionSummary = {
      face: faceState,
      palm: palmState,
      handwriting: hwState,
      voice: voiceState,
      chakra: chakraState,
      reportGenerated: false,
      updatedAt: new Date().toISOString(),
    };

    if (options?.generateReport) {
      const mode = options.phrasingMode || 'ai_hybrid';
      report(
        `Generating ${mode === 'ai_hybrid' ? 'Personalized' : 'Template'} EKASA report for ${row.clientName}...`
      );
      const confirmedDrafts: SkillVerificationRecord[] = drafts.map((d) => ({
        ...d,
        status: 'confirmed',
        confirmedByUid: actor.uid,
        confirmedByName: actor.displayName,
      }));
      await AssessmentRepository.confirmAllSkillsBatch(created.id, confirmedDrafts, actor);

      const notesBySkill = {
        face: faceNote,
        palm: palmNote,
        handwriting: hwNote,
        astrology: `Sun ${astrologyData.sunSign}, Moon ${astrologyData.moonSign}, Ascendant ${astrologyData.ascendantSign}`,
        voice: voiceNote,
        chakra: chakraDraft.notes,
      };

      const generated = await ApiClient.processAndGenerateReport({
        clientName: row.clientName,
        gender: row.gender,
        phrasingMode: mode,
        birthDetails: {
          birthDate: row.birthDate,
          birthTime: row.birthTime,
          latitude: resolvedPlace.latitude,
          longitude: resolvedPlace.longitude,
          timezoneOffset: resolvedPlace.timezoneOffset,
        },
        inputs: {
          face: faceDraft,
          palm: palmDraft,
          handwriting: hwDraft,
          astrology: astrologyData,
          voice: voiceData,
          chakra: chakraDraft,
        },
        notesBySkill,
        recomputeAstrology: false,
      });

      await AssessmentRepository.saveLockedReport(
        created.id,
        {
          reportId: 'current',
          status: 'finalized',
          integrityHash: generated.integrityHash,
          coreData: generated.coreData,
          phrasing: generated.phrasing,
          lockedByUid: actor.uid,
          lockedByName: actor.displayName,
        },
        false,
        actor
      );
      await AssessmentRepository.finalizeReport(created.id, generated.phrasing, actor);

      extractionSummary.reportGenerated = true;
      extractionSummary.birdCombination = generated.coreData.birdCombinationLabel;
      extractionSummary.iaces = generated.coreData.iaceq;
      extractionSummary.phrasingMode = generated.phrasing.phrasingMode || mode;
    }

    return {
      assessmentId: created.id,
      clientName: created.clientName,
      mediaCount: mediaAttachments.length,
      extractionSummary,
    };
  }
}

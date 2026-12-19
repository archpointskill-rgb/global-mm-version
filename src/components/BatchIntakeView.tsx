import { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Mic,
  Square,
  CheckCircle2,
  AlertCircle,
  Compass,
  FileAudio,
  Image as ImageIcon,
  ArrowLeft,
  Activity,
  Clock,
} from 'lucide-react';
import {
  VOLUMETRIC_LIMITS,
  type AssessmentMediaRecord,
  type AstrologyData,
  type ChakraData,
  type FaceReadingData,
  type HandwritingData,
  type PalmReadingData,
  type SkillVerificationRecord,
  type VoiceAcousticData,
} from '../types/ekasa';
import { ApiClient } from '../services/ApiClient';
import { AudioAnalyzer } from '../services/AudioAnalyzer';
import { compressImageFile } from '../utils/imageCompression';
import { deriveAstrologyAlignedDrafts } from '../utils/modalityDefaults';
import { BirthPlacePicker, type ResolvedBirthLocation } from './BirthPlacePicker';

export interface BatchIntakePrefill {
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  gender?: 'female' | 'male' | 'other';
  birthDate?: string;
  anniversaryDate?: string;
  birthTime?: string;
  birthPlace?: string;
  latitude?: string;
  longitude?: string;
  timezoneOffset?: string;
  sourcePlan?: string;
}

interface IntakeSubmissionPayload {
  intake: {
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    gender: 'female' | 'male' | 'other';
    birthDate: string;
    anniversaryDate?: string;
    birthTime: string;
    birthPlace: string;
    latitude: number;
    longitude: number;
    timezoneOffset: number;
  };
  drafts: SkillVerificationRecord[];
  mediaAttachments: Omit<AssessmentMediaRecord, 'uploadedAt'>[];
}

interface BatchIntakeViewProps {
  mode?: 'staff' | 'client';
  expiresAtMs?: number;
  initialPrefill?: BatchIntakePrefill;
  canGenerateReport?: boolean;
  onCancel?: () => void;
  onCompleteBatchOnboarding: (payload: IntakeSubmissionPayload) => Promise<void>;
  onCompleteAndGenerateReport?: (payload: IntakeSubmissionPayload) => Promise<void>;
}

interface EncodedImage {
  fileName: string;
  base64: string;
  mimeType: string;
  previewUrl: string;
}

async function encodeImage(file: File): Promise<EncodedImage> {
  const compressed = await compressImageFile(file, 960, 0.8);
  return {
    fileName: compressed.fileName,
    base64: compressed.base64,
    mimeType: compressed.mimeType,
    previewUrl: compressed.dataUrl,
  };
}

export function BatchIntakeView({
  mode = 'staff',
  expiresAtMs,
  initialPrefill,
  canGenerateReport = false,
  onCancel,
  onCompleteBatchOnboarding,
  onCompleteAndGenerateReport,
}: BatchIntakeViewProps) {
  const isClientMode = mode === 'client';
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAtMs) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAtMs]);

  const inviteRemainingMs = expiresAtMs ? Math.max(0, expiresAtMs - nowMs) : null;
  const isInviteExpired = expiresAtMs !== undefined && nowMs > expiresAtMs;

  // M1-M4 Personal & Birth Inputs (no visible Lat/Lon/UTC inputs)
  const [clientName, setClientName] = useState(initialPrefill?.clientName || '');
  const [clientEmail, setClientEmail] = useState(initialPrefill?.clientEmail || '');
  const [clientPhone, setClientPhone] = useState(initialPrefill?.clientPhone || '');
  const [gender, setGender] = useState<'female' | 'male' | 'other'>(initialPrefill?.gender || 'female');
  const [birthDate, setBirthDate] = useState(initialPrefill?.birthDate || '2006-03-01');
  const [anniversaryDate, setAnniversaryDate] = useState(initialPrefill?.anniversaryDate || '');
  const [birthTime, setBirthTime] = useState(initialPrefill?.birthTime || '12:52');
  const [location, setLocation] = useState<ResolvedBirthLocation>({
    birthPlace: initialPrefill?.birthPlace || 'Jaipur, India',
    latitude: initialPrefill?.latitude ? Number(initialPrefill.latitude) : 26.9124,
    longitude: initialPrefill?.longitude ? Number(initialPrefill.longitude) : 75.7873,
    timezoneOffset: initialPrefill?.timezoneOffset ? Number(initialPrefill.timezoneOffset) : 5.5,
  });

  // Live Auto-Extracted Diagnostic States (Staff Workspace)
  const [liveAstrology, setLiveAstrology] = useState<AstrologyData | null>(null);
  const [astroStatus, setAstroStatus] = useState<'idle' | 'computing' | 'ready' | 'error'>('idle');
  const [liveImageDrafts, setLiveImageDrafts] = useState<
    Partial<
      Record<
        'face' | 'palm' | 'handwriting',
        {
          status: 'extracting' | 'ready' | 'error';
          structuredDraft?: Record<string, unknown>;
          practitionerNote?: string;
          message?: string;
        }
      >
    >
  >({});
  const [liveVoiceMetrics, setLiveVoiceMetrics] = useState<VoiceAcousticData | null>(null);
  const [liveChakraData, setLiveChakraData] = useState<ChakraData | null>(null);

  // M6-M9 Media Inputs uploaded all at once
  const [faceImg, setFaceImg] = useState<EncodedImage | null>(null);
  const [palmFrontImg, setPalmFrontImg] = useState<EncodedImage | null>(null);
  const [palmSecondaryImg, setPalmSecondaryImg] = useState<EncodedImage | null>(null);
  const [handwritingImg, setHandwritingImg] = useState<EncodedImage | null>(null);
  const [voiceFile, setVoiceFile] = useState<{ name: string; blob: Blob } | null>(null);
  const [geniusInsightsFile, setGeniusInsightsFile] = useState<{
    fileName: string;
    textContent?: string;
    imageBase64?: string;
    mimeType?: string;
  } | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [processingStep, setProcessingStep] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Auto-run Ephemeris whenever verified birth coordinates change (in Staff mode)
  useEffect(() => {
    if (isClientMode) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !/^\d{2}:\d{2}/.test(birthTime)) {
      return;
    }

    let cancelled = false;
    setAstroStatus('computing');
    const timer = window.setTimeout(() => {
      ApiClient.calculateAstrology({
        birthDate,
        birthTime,
        latitude: location.latitude,
        longitude: location.longitude,
        timezoneOffset: location.timezoneOffset,
      })
        .then((data) => {
          if (!cancelled) {
            setLiveAstrology(data);
            setAstroStatus('ready');
          }
        })
        .catch(() => {
          if (!cancelled) setAstroStatus('error');
        });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isClientMode,
    birthDate,
    birthTime,
    location.latitude,
    location.longitude,
    location.timezoneOffset,
  ]);

  const extractModalityDraft = async (
    skillId: 'face' | 'palm' | 'handwriting',
    encoded: EncodedImage
  ) => {
    if (isClientMode) return;
    setLiveImageDrafts((prev) => ({
      ...prev,
      [skillId]: {
        status: 'extracting',
        message: `Analyzing ${skillId} features from uploaded photo...`,
      },
    }));
    try {
      const result = await ApiClient.analyzeModalityImage({
        skillId,
        imageBase64: encoded.base64,
        mimeType: encoded.mimeType,
      });
      setLiveImageDrafts((prev) => ({
        ...prev,
        [skillId]: {
          status: 'ready',
          structuredDraft: result.structuredDraft as unknown as Record<string, unknown>,
          practitionerNote: result.practitionerNote,
          message: `Extracted: ${result.practitionerNote}`,
        },
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image analysis failed.';
      setLiveImageDrafts((prev) => ({
        ...prev,
        [skillId]: {
          status: 'error',
          message: `Analysis unavailable: ${msg}`,
        },
      }));
    }
  };

  const handleFaceUpload = async (file: File | undefined) => {
    if (!file) return;
    const encoded = await encodeImage(file);
    setFaceImg(encoded);
    void extractModalityDraft('face', encoded);
  };

  const handlePalmFrontUpload = async (file: File | undefined) => {
    if (!file) return;
    const encoded = await encodeImage(file);
    setPalmFrontImg(encoded);
    void extractModalityDraft('palm', encoded);
  };

  const handleHandwritingUpload = async (file: File | undefined) => {
    if (!file) return;
    const encoded = await encodeImage(file);
    setHandwritingImg(encoded);
    void extractModalityDraft('handwriting', encoded);
  };

  const handleVoiceUpload = async (name: string, blob: Blob) => {
    setVoiceFile({ name, blob });
    if (isClientMode) return;
    try {
      const metrics = await AudioAnalyzer.analyzeAudioBlob(blob);
      setLiveVoiceMetrics(metrics);
    } catch {
      setLiveVoiceMetrics(null);
    }
  };

  const handleGeniusInsightsSelect = async (file: File | undefined) => {
    if (!file) return;
    setErrorBanner(null);
    let payload: {
      fileName: string;
      textContent?: string;
      imageBase64?: string;
      mimeType?: string;
    };
    if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)) {
      const encoded = await encodeImage(file);
      payload = {
        fileName: file.name,
        imageBase64: encoded.base64,
        mimeType: encoded.mimeType,
      };
    } else {
      const textContent = await file.text();
      payload = {
        fileName: file.name,
        textContent: textContent.slice(0, 45000),
      };
    }
    setGeniusInsightsFile(payload);
    if (!isClientMode) {
      try {
        const parsed = await ApiClient.parseGeniusInsightsReport(payload);
        setLiveChakraData(parsed);
      } catch {
        setLiveChakraData(null);
      }
    }
  };

  // Multi-file smart auto-router: select all client files at once
  const handleSelectAllFilesAtOnce = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorBanner(null);

    let nextFace = faceImg;
    let nextPalm = palmFrontImg;
    let nextHw = handwritingImg;

    const batchTargets: Partial<
      Record<'face' | 'palm' | 'handwriting', { imageBase64: string; mimeType: string }>
    > = {};

    const files = Array.from(fileList);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|webm)$/i.test(lower)) {
        await handleVoiceUpload(file.name, file);
        continue;
      }

      if (lower.includes('genius') || lower.includes('chakra') || /\.(txt|csv|json|md)$/i.test(lower)) {
        await handleGeniusInsightsSelect(file);
        continue;
      }

      if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(lower)) {
        const encoded = await encodeImage(file);
        if (lower.includes('face') || lower.includes('photo') || lower.includes('portrait')) {
          nextFace = encoded;
          setFaceImg(encoded);
          batchTargets.face = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
        } else if (lower.includes('handwriting') || lower.includes('writing') || lower.includes('hw')) {
          nextHw = encoded;
          setHandwritingImg(encoded);
          batchTargets.handwriting = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
        } else if (lower.includes('right') || lower.includes('palm') || lower.includes('front') || lower.includes('left')) {
          if (!nextPalm && !lower.includes('left')) {
            nextPalm = encoded;
            setPalmFrontImg(encoded);
            batchTargets.palm = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
          } else {
            setPalmSecondaryImg(encoded);
          }
        } else {
          if (!nextFace) {
            nextFace = encoded;
            setFaceImg(encoded);
            batchTargets.face = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
          } else if (!nextPalm) {
            nextPalm = encoded;
            setPalmFrontImg(encoded);
            batchTargets.palm = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
          } else if (!nextHw) {
            nextHw = encoded;
            setHandwritingImg(encoded);
            batchTargets.handwriting = { imageBase64: encoded.base64, mimeType: encoded.mimeType };
          } else {
            setPalmSecondaryImg(encoded);
          }
        }
      }
    }

    const batchKeys = Object.keys(batchTargets) as Array<'face' | 'palm' | 'handwriting'>;
    if (!isClientMode && batchKeys.length > 0) {
      await Promise.all(
        batchKeys.map(async (k) => {
          const target = batchTargets[k];
          if (!target) return;
          const fileName =
            k === 'face'
              ? nextFace?.fileName || 'face.jpg'
              : k === 'palm'
                ? nextPalm?.fileName || 'palm.jpg'
                : nextHw?.fileName || 'handwriting.jpg';
          await extractModalityDraft(k, {
            fileName,
            base64: target.imageBase64,
            mimeType: target.mimeType,
            previewUrl: '',
          });
        })
      );
    }
  };

  const handleToggleRecording = async () => {
    setErrorBanner(null);
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        void handleVoiceUpload('live-voice-capture.webm', blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorBanner('Microphone access unavailable. Please select an audio file instead.');
    }
  };

  const handleRunBatchPipeline = async (
    e: React.FormEvent,
    targetAction: 'drafts' | 'generate_report' = canGenerateReport && onCompleteAndGenerateReport ? 'generate_report' : 'drafts'
  ) => {
    e.preventDefault();
    setErrorBanner(null);

    if (isInviteExpired) {
      setErrorBanner('This 10-minute form session has expired. Please request a fresh link from Arch Point Wellness.');
      return;
    }

    if (!clientName.trim()) {
      setErrorBanner('Full name is required.');
      return;
    }
    if (isClientMode && (!clientEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim()))) {
      setErrorBanner('A valid email address is required so we can send your confirmation and EKASA report.');
      return;
    }
    if (!location.birthPlace.trim()) {
      setErrorBanner('Place of Birth is required.');
      return;
    }

    try {
      // Automatically verify coordinates & DST offset if user edited place text directly without picking from dropdown
      let resolvedLoc = location;
      setProcessingStep('Verifying Place of Birth & regional timezone...');
      try {
        const lookup = await ApiClient.resolveBirthPlace(location.birthPlace, birthDate);
        if (lookup.primary) {
          resolvedLoc = {
            birthPlace: lookup.primary.placeLabel,
            latitude: lookup.primary.latitude,
            longitude: lookup.primary.longitude,
            timezoneOffset: lookup.primary.timezoneOffset,
          };
        }
      } catch {
        // Keep current location coords if lookup endpoint unavailable
      }

      // Step 1: Use cached live Astrology chart if coordinates match, else compute M2-M5 Astrology & Numerology
      setProcessingStep('Running M2–M5 horoscope & numerology calculation...');
      const coordsMatchLive =
        liveAstrology &&
        Math.abs(resolvedLoc.latitude - location.latitude) < 0.01 &&
        Math.abs(resolvedLoc.longitude - location.longitude) < 0.01;
      const astrologyData = coordsMatchLive
        ? liveAstrology!
        : await ApiClient.calculateAstrology({
            birthDate,
            birthTime,
            latitude: resolvedLoc.latitude,
            longitude: resolvedLoc.longitude,
            timezoneOffset: resolvedLoc.timezoneOffset,
          });

      // Step 2: M9 Voice Acoustic Signal Extraction (reuse auto-extracted metrics if available)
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
        ...(geniusInsightsFile ? { geniusInsightsFileName: geniusInsightsFile.fileName } : {}),
      };
      let voiceNote = 'No audio sample uploaded; baseline placeholder metrics awaiting IT verification.';

      if (voiceFile) {
        setProcessingStep('Extracting M9 voice acoustic parameters...');
        voiceData = liveVoiceMetrics || (await AudioAnalyzer.analyzeAudioBlob(voiceFile.blob));
        if (geniusInsightsFile) {
          voiceData = { ...voiceData, geniusInsightsFileName: geniusInsightsFile.fileName };
        }
        voiceNote = `Extracted from "${voiceFile.name}" (${voiceData.durationSeconds}s, ${voiceData.pitchHzMean} Hz).`;
      }

      // Step 4: Parse Genius Insights report for Chakra Matrix (if uploaded & not cached)
      let chakraDraft: ChakraData = {
        provided: false,
        notes: 'Awaiting Genius Insights Chakra scan report upload (Section 13 placeholder).',
      };
      if (geniusInsightsFile) {
        setProcessingStep('Parsing Genius Insights Chakra report...');
        if (liveChakraData) {
          chakraDraft = liveChakraData;
        } else {
          try {
            chakraDraft = await ApiClient.parseGeniusInsightsReport(geniusInsightsFile);
          } catch {
            chakraDraft = {
              provided: false,
              sourceFileName: geniusInsightsFile.fileName,
              notes: `Uploaded "${geniusInsightsFile.fileName}". Review and enter Chakra scores in Workbench.`,
            };
          }
        }
      }

      const fallbackDrafts = deriveAstrologyAlignedDrafts(astrologyData);

      let faceDraft: FaceReadingData =
        (liveImageDrafts.face?.structuredDraft as unknown as FaceReadingData | undefined) ||
        fallbackDrafts.face;
      let palmDraft: PalmReadingData =
        (liveImageDrafts.palm?.structuredDraft as unknown as PalmReadingData | undefined) ||
        fallbackDrafts.palm;
      let hwDraft: HandwritingData =
        (liveImageDrafts.handwriting?.structuredDraft as unknown as HandwritingData | undefined) ||
        fallbackDrafts.handwriting;

      // If an image is attached in staff mode and wasn't finished extracting yet, extract it now
      if (!isClientMode) {
        if (faceImg && !liveImageDrafts.face?.structuredDraft) {
          setProcessingStep('Analyzing uploaded face portrait...');
          try {
            const res = await ApiClient.analyzeModalityImage({
              skillId: 'face',
              imageBase64: faceImg.base64,
              mimeType: faceImg.mimeType,
            });
            faceDraft = res.structuredDraft as FaceReadingData;
          } catch (err) {
            faceDraft = {
              ...fallbackDrafts.face,
              ambiguityFlag: `Face extraction error: ${err instanceof Error ? err.message : 'failed'}.`,
            };
          }
        }
        if ((palmFrontImg || palmSecondaryImg) && !liveImageDrafts.palm?.structuredDraft) {
          const target = palmFrontImg || palmSecondaryImg!;
          setProcessingStep('Analyzing uploaded palm photo...');
          try {
            const res = await ApiClient.analyzeModalityImage({
              skillId: 'palm',
              imageBase64: target.base64,
              mimeType: target.mimeType,
            });
            palmDraft = res.structuredDraft as PalmReadingData;
          } catch (err) {
            palmDraft = {
              ...fallbackDrafts.palm,
              ambiguityFlag: `Palm extraction error: ${err instanceof Error ? err.message : 'failed'}.`,
            };
          }
        }
        if (handwritingImg && !liveImageDrafts.handwriting?.structuredDraft) {
          setProcessingStep('Analyzing uploaded handwriting sample...');
          try {
            const res = await ApiClient.analyzeModalityImage({
              skillId: 'handwriting',
              imageBase64: handwritingImg.base64,
              mimeType: handwritingImg.mimeType,
            });
            hwDraft = res.structuredDraft as HandwritingData;
          } catch (err) {
            hwDraft = {
              ...fallbackDrafts.handwriting,
              ambiguityFlag: `Handwriting extraction error: ${err instanceof Error ? err.message : 'failed'}.`,
            };
          }
        }
      }

      const drafts: SkillVerificationRecord[] = [
        {
          skillId: 'face',
          status: 'draft',
          structuredData: faceDraft as unknown as Record<string, unknown>,
          verifiedNotes:
            liveImageDrafts.face?.practitionerNote ||
            faceDraft.ambiguityFlag ||
            '',
          confirmedByUid: '',
          confirmedByName: '',
        },
        {
          skillId: 'palm',
          status: 'draft',
          structuredData: palmDraft as unknown as Record<string, unknown>,
          verifiedNotes:
            liveImageDrafts.palm?.practitionerNote ||
            palmDraft.ambiguityFlag ||
            '',
          confirmedByUid: '',
          confirmedByName: '',
        },
        {
          skillId: 'handwriting',
          status: 'draft',
          structuredData: hwDraft as unknown as Record<string, unknown>,
          verifiedNotes:
            liveImageDrafts.handwriting?.practitionerNote ||
            hwDraft.ambiguityFlag ||
            '',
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

      const mediaAttachments: Omit<AssessmentMediaRecord, 'uploadedAt'>[] = [];
      if (faceImg) {
        mediaAttachments.push({
          mediaId: 'face',
          fileName: faceImg.fileName,
          mimeType: faceImg.mimeType,
          dataUrl: faceImg.previewUrl,
        });
      }
      if (palmFrontImg) {
        mediaAttachments.push({
          mediaId: 'palm_front',
          fileName: palmFrontImg.fileName,
          mimeType: palmFrontImg.mimeType,
          dataUrl: palmFrontImg.previewUrl,
        });
      }
      if (palmSecondaryImg) {
        mediaAttachments.push({
          mediaId: 'palm_secondary',
          fileName: palmSecondaryImg.fileName,
          mimeType: palmSecondaryImg.mimeType,
          dataUrl: palmSecondaryImg.previewUrl,
        });
      }
      if (handwritingImg) {
        mediaAttachments.push({
          mediaId: 'handwriting',
          fileName: handwritingImg.fileName,
          mimeType: handwritingImg.mimeType,
          dataUrl: handwritingImg.previewUrl,
        });
      }
      if (geniusInsightsFile?.imageBase64 && geniusInsightsFile.mimeType) {
        mediaAttachments.push({
          mediaId: 'genius_insights',
          fileName: geniusInsightsFile.fileName,
          mimeType: geniusInsightsFile.mimeType,
          dataUrl: `data:${geniusInsightsFile.mimeType};base64,${geniusInsightsFile.imageBase64}`,
        });
      }

      const submissionPayload: IntakeSubmissionPayload = {
        intake: {
          clientName: clientName.trim(),
          clientEmail: clientEmail.trim(),
          clientPhone: clientPhone.trim(),
          gender,
          birthDate,
          ...(anniversaryDate.trim() ? { anniversaryDate: anniversaryDate.trim() } : {}),
          birthTime,
          birthPlace: resolvedLoc.birthPlace.trim(),
          latitude: resolvedLoc.latitude,
          longitude: resolvedLoc.longitude,
          timezoneOffset: resolvedLoc.timezoneOffset,
        },
        drafts,
        mediaAttachments,
      };

      if (targetAction === 'generate_report' && onCompleteAndGenerateReport && !isClientMode) {
        setProcessingStep('Compiling all EKASA skill engines & generating A4 report...');
        await onCompleteAndGenerateReport(submissionPayload);
      } else {
        setProcessingStep(
          isClientMode
            ? 'Submitting your EKASA registration securely...'
            : 'Saving client dossier and M1–M9 module drafts...'
        );
        await onCompleteBatchOnboarding(submissionPayload);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setProcessingStep(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          {!isClientMode && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </button>
          )}
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {isClientMode
              ? 'EKASA Client Intake Form'
              : 'New Client Intake & Input Upload'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isClientMode
              ? 'Complete your birth details and upload your photos, handwriting, and voice clip.'
              : 'Enter client details and upload all diagnostic inputs in one step.'}
          </p>
        </div>
      </div>

      {inviteRemainingMs !== null && (
        <div
          className={`p-3.5 rounded-md border text-xs flex items-center justify-between gap-3 ${
            isInviteExpired
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {isInviteExpired
                ? 'This 10-minute client intake form link has expired.'
                : 'Time-Limited Client Form Access — Complete & submit before the timer expires.'}
            </span>
          </div>
          <span className="font-mono font-bold text-sm tabular-nums shrink-0">
            {`${String(Math.floor(inviteRemainingMs / 60000)).padStart(2, '0')}:${String(
              Math.floor((inviteRemainingMs % 60000) / 1000)
            ).padStart(2, '0')}`}
          </span>
        </div>
      )}

      {initialPrefill?.sourcePlan && (
        <div className="p-3.5 rounded-md bg-slate-100 border border-slate-300 text-xs text-slate-800">
          Client details pre-filled from <strong className="font-semibold">{initialPrefill.sourcePlan}</strong>. Attach the remaining inputs below to complete onboarding.
        </div>
      )}

      {errorBanner && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleRunBatchPipeline(e)} className="space-y-6">
        {/* Section 1: Personal & Birth Details */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              01. Personal Details &amp; Birth Information
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Your Place of Birth automatically computes regional timezone and astrological coordinates.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={VOLUMETRIC_LIMITS.CLIENT_NAME_MAX}
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Divya Sharma"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address {isClientMode ? '*' : '(Report Delivery)'}
              </label>
              <input
                type="email"
                required={isClientMode}
                maxLength={VOLUMETRIC_LIMITS.CLIENT_EMAIL_MAX}
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone / WhatsApp Number
              </label>
              <input
                type="tel"
                maxLength={VOLUMETRIC_LIMITS.CLIENT_PHONE_MAX}
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'female' | 'male' | 'other')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date of Birth *
              </label>
              <input
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Time of Birth *
              </label>
              <input
                type="time"
                required
                value={birthTime}
                onChange={(e) => setBirthTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Anniversary Date (Optional)
              </label>
              <input
                type="date"
                value={anniversaryDate}
                onChange={(e) => setAnniversaryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              {/* Place of Birth Auto-Detection without manual Lat/Lon/UTC */}
              <BirthPlacePicker
                value={location}
                birthDate={birthDate}
                onChange={setLocation}
              />
            </div>
          </div>

          {!isClientMode && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Compass className="w-3.5 h-3.5 text-[#1E3A5F] shrink-0" />
                {astroStatus === 'computing' ? (
                  <span>Auto-computing sidereal Ephemeris, Nakshatra &amp; Numerology...</span>
                ) : liveAstrology ? (
                  <span>
                    <strong>Live Ephemeris Ready:</strong> Sun {liveAstrology.sunSign} · Moon{' '}
                    {liveAstrology.moonSign} · Ascendant {liveAstrology.ascendantSign} ({liveAstrology.nakshatra}) ·
                    Life Path #{liveAstrology.numerology.lifePathNumber}
                  </span>
                ) : (
                  <span>Enter birth date, time &amp; place to auto-run Ephemeris.</span>
                )}
              </div>
              {liveAstrology && (
                <span className="font-mono text-[11px] text-emerald-700 font-semibold shrink-0">
                  M2–M5 Synced
                </span>
              )}
            </div>
          )}
        </div>

        {/* Section 2: Upload All Diagnostic Inputs At Once */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                02. Upload All Multi-Modal Inputs At Once
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select multiple files together or upload each input slot individually (Face, Palms, Handwriting, Voice &amp; Genius Insights).
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Select All Files Together</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,audio/*,.txt,.csv,.json,.md"
                className="hidden"
                onChange={(e) => void handleSelectAllFilesAtOnce(e.target.files)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Slot 1: Face Photo */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Face Photo (Portrait)</span>
                {faceImg && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              {faceImg ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <img
                      src={faceImg.previewUrl}
                      alt="Client face preview"
                      className="w-12 h-12 object-cover rounded border border-slate-200"
                    />
                    <span className="text-xs text-slate-600 truncate">{faceImg.fileName}</span>
                  </div>
                  {!isClientMode && liveImageDrafts.face?.message && (
                    <div
                      className={`text-[11px] ${
                        liveImageDrafts.face.status === 'error'
                          ? 'text-rose-700'
                          : liveImageDrafts.face.status === 'extracting'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {liveImageDrafts.face.message}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Front-facing portrait (.jpg / .png)</span>
                </div>
              )}
              <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <span>{faceImg ? 'Replace Photo' : 'Choose Face Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      await handleFaceUpload(f);
                    } catch (err) {
                      setErrorBanner(err instanceof Error ? err.message : 'Unable to read image.');
                    }
                  }}
                />
              </label>
            </div>

            {/* Slot 2: Palm Front */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Right / Dominant Palm</span>
                {palmFrontImg && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              {palmFrontImg ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <img
                      src={palmFrontImg.previewUrl}
                      alt="Primary palm preview"
                      className="w-12 h-12 object-cover rounded border border-slate-200"
                    />
                    <span className="text-xs text-slate-600 truncate">{palmFrontImg.fileName}</span>
                  </div>
                  {!isClientMode && liveImageDrafts.palm?.message && (
                    <div
                      className={`text-[11px] ${
                        liveImageDrafts.palm.status === 'error'
                          ? 'text-rose-700'
                          : liveImageDrafts.palm.status === 'extracting'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {liveImageDrafts.palm.message}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Clear open palm photo (.jpg / .png)</span>
                </div>
              )}
              <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <span>{palmFrontImg ? 'Replace Palm' : 'Choose Palm Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      await handlePalmFrontUpload(f);
                    } catch (err) {
                      setErrorBanner(err instanceof Error ? err.message : 'Unable to read image.');
                    }
                  }}
                />
              </label>
            </div>

            {/* Slot 3: Left Palm */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Left / Secondary Palm</span>
                {palmSecondaryImg && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              {palmSecondaryImg ? (
                <div className="flex items-center gap-3">
                  <img
                    src={palmSecondaryImg.previewUrl}
                    alt="Secondary palm preview"
                    className="w-12 h-12 object-cover rounded border border-slate-200"
                  />
                  <span className="text-xs text-slate-600 truncate">{palmSecondaryImg.fileName}</span>
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Secondary hand reference</span>
                </div>
              )}
              <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <span>{palmSecondaryImg ? 'Replace Image' : 'Choose Secondary Palm'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      setPalmSecondaryImg(await encodeImage(f));
                    } catch (err) {
                      setErrorBanner(err instanceof Error ? err.message : 'Unable to read image.');
                    }
                  }}
                />
              </label>
            </div>

            {/* Slot 4: Handwriting Sample */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Handwriting Sample</span>
                {handwritingImg && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              {handwritingImg ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <img
                      src={handwritingImg.previewUrl}
                      alt="Handwriting preview"
                      className="w-12 h-12 object-cover rounded border border-slate-200"
                    />
                    <span className="text-xs text-slate-600 truncate">{handwritingImg.fileName}</span>
                  </div>
                  {!isClientMode && liveImageDrafts.handwriting?.message && (
                    <div
                      className={`text-[11px] ${
                        liveImageDrafts.handwriting.status === 'error'
                          ? 'text-rose-700'
                          : liveImageDrafts.handwriting.status === 'extracting'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {liveImageDrafts.handwriting.message}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Unlined page sample (.jpg / .png)</span>
                </div>
              )}
              <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <span>{handwritingImg ? 'Replace Sample' : 'Choose Handwriting'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      await handleHandwritingUpload(f);
                    } catch (err) {
                      setErrorBanner(err instanceof Error ? err.message : 'Unable to read image.');
                    }
                  }}
                />
              </label>
            </div>

            {/* Slot 5: Voice Audio */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Voice Sample (Acoustics)</span>
                {voiceFile && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              <div className="text-xs text-slate-600 flex items-center gap-1.5">
                <FileAudio className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">
                  {voiceFile ? `Loaded: ${voiceFile.name}` : 'Upload audio or record voice'}
                </span>
              </div>
              {!isClientMode && liveVoiceMetrics && (
                <div className="text-[11px] text-teal-700 truncate">
                  {liveVoiceMetrics.durationSeconds}s · {liveVoiceMetrics.pitchHzMean} Hz · {liveVoiceMetrics.vocalProfileLabel}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                  <span>{voiceFile ? 'Replace Audio' : 'Choose Audio'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleVoiceUpload(f.name, f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleToggleRecording()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded ${
                    isRecording
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{isRecording ? 'Stop' : 'Record'}</span>
                </button>
              </div>
            </div>

            {/* Slot 6: Genius Insights Chakra Report */}
            <div className="p-4 border border-slate-200 rounded-md bg-slate-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Genius Insights Report (Chakra)
                </span>
                {geniusInsightsFile && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              <div className="text-xs text-slate-600 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">
                  {geniusInsightsFile
                    ? `Loaded: ${geniusInsightsFile.fileName}`
                    : 'Optional Genius Insights export (.txt/.csv/.jpg)'}
                </span>
              </div>
              {!isClientMode && liveChakraData?.provided && (
                <div className="text-[11px] text-teal-700">
                  Parsed {liveChakraData.centers?.length || 7} Chakra energetic centers
                </div>
              )}
              <label className="inline-block px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <span>{geniusInsightsFile ? 'Replace File' : 'Upload Genius Insights'}</span>
                <input
                  type="file"
                  accept=".txt,.csv,.json,.md,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleGeniusInsightsSelect(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-xs text-slate-500">
              {isClientMode
                ? 'All details and uploaded media are saved securely to Arch Point Wellness Pvt. Ltd.'
                : 'Auto-runs Ephemeris, Voice Acoustics, Chakra & photo insights to save directly or generate the A4 report.'}
            </p>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isClientMode && canGenerateReport && onCompleteAndGenerateReport && (
                <button
                  type="button"
                  disabled={Boolean(processingStep) || isInviteExpired}
                  onClick={(e) => void handleRunBatchPipeline(e, 'drafts')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <span>Save Drafts for Workbench</span>
                </button>
              )}

              <button
                type="submit"
                disabled={Boolean(processingStep) || isInviteExpired}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  !isClientMode && canGenerateReport && onCompleteAndGenerateReport
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-[#1E3A5F] hover:bg-[#162C49]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {processingStep ||
                    (isClientMode
                      ? 'Submit Registration'
                      : canGenerateReport && onCompleteAndGenerateReport
                        ? 'Process All & Generate EKASA Report'
                        : 'Save & Process All Inputs')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

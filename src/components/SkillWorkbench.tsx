import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleDot,
  Lock,
  Mic,
  Square,
  Upload,
  ShieldCheck,
  Calculator,
  FileText,
  AlertCircle,
  Image as ImageIcon,
  Eye,
  X,
} from 'lucide-react';
import {
  VOLUMETRIC_LIMITS,
  type AssessmentMediaId,
  type AssessmentMediaRecord,
  type AstrologyData,
  type BirdType,
  type ChakraData,
  type ClientAssessment,
  type FaceReadingData,
  type HandwritingData,
  type LockedReportDocument,
  type PalmReadingData,
  type SkillId,
  type SkillVerificationRecord,
  type TeamMember,
  type VoiceAcousticData,
} from '../types/ekasa';
import { ApiClient } from '../services/ApiClient';
import { AudioAnalyzer } from '../services/AudioAnalyzer';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { compressImageFile } from '../utils/imageCompression';
import { deriveAstrologyAlignedDrafts } from '../utils/modalityDefaults';
import {
  buildDeterministicPhrasing,
  resolveBrainDominance,
  resolveLearnerPattern,
  resolveVakProfile,
} from '../utils/ekasaReportHelpers';

interface SkillWorkbenchProps {
  assessment: ClientAssessment;
  skills: Partial<Record<SkillId, SkillVerificationRecord>>;
  lockedReport: LockedReportDocument | null;
  currentUser: TeamMember;
  onSaveSkill: (
    skill: SkillVerificationRecord,
    confirmedCountAfter: number
  ) => Promise<void>;
  onConfirmSkillsBatch: (skills: SkillVerificationRecord[]) => Promise<void>;
  onLockCoreAndSave: (
    report: Omit<LockedReportDocument, 'createdAt' | 'updatedAt'>,
    isExisting: boolean
  ) => Promise<void>;
  onFinalizeReport: (phrasing: LockedReportDocument['phrasing']) => Promise<void>;
  onOpenReportPreview: () => void;
}

const CORE_SKILLS: Array<{ id: SkillId; label: string; subtitle: string }> = [
  { id: 'face', label: '01. Face Reading', subtitle: 'Physiognomy & types' },
  { id: 'palm', label: '02. Palm Reading', subtitle: 'Cheirognomy & lines' },
  { id: 'handwriting', label: '03. Handwriting', subtitle: 'Zones, forms & traits' },
  { id: 'astrology', label: '04. Astrology', subtitle: 'Parāśari & 0–80 Dasha' },
  { id: 'voice', label: '05. Voice Acoustics', subtitle: 'Pitch, RMS & cadence' },
  { id: 'chakra', label: '06. Chakra (Optional)', subtitle: 'Section 13 placeholder' },
];

const DEFAULT_FACE: FaceReadingData = {
  upperZone: 'balanced_smooth',
  middleZone: 'harmonious_bridge',
  lowerZone: 'rounded_empathetic',
  eyeExpression: 'calm_receptive',
  foreheadClarity: 'clear_open',
  primaryTemperamentSignal: 'Dove',
};

const DEFAULT_PALM: PalmReadingData = {
  handElement: 'Water',
  heartLine: 'deep_curved_warm',
  headLine: 'long_sloping_creative',
  lifeLine: 'wide_sweeping_vital',
  fateLine: 'subtle_self_directed',
  dominantMount: 'Luna',
  primaryTemperamentSignal: 'Dove',
};

const DEFAULT_HANDWRITING: HandwritingData = {
  topMargin: 'balanced',
  penPressure: 'light',
  baselineAngle: 'level',
  letterSize: 'medium',
  lineSpacing: 'balanced',
  wordSpacing: 'balanced',
  slantAngle: 'right_inclined',
  graphologyTraits: ['Empathetic responsiveness', 'Calm relational poise'],
  primaryTemperamentSignal: 'Dove',
};

const DEFAULT_VOICE: VoiceAcousticData = {
  durationSeconds: 0,
  pitchHzMean: 185,
  pitchHzStd: 18.5,
  pitchHzMin: 145,
  pitchHzMax: 230,
  energyRms: 0.045,
  pauseRatio: 0.28,
  onsetRatePerSec: 3.1,
  spectralCentroidHz: 1420,
  vocalProfileLabel: 'Warm, Measured & Composed Cadence',
  primaryTemperamentSignal: 'Dove',
};

const DEFAULT_CHAKRA: ChakraData = {
  provided: false,
  notes: 'Awaiting Chakra energetic scan upload.',
  centers: [
    { name: 'Root (Muladhara)', balanceScore: 76, state: 'Balanced' },
    { name: 'Sacral (Svadhisthana)', balanceScore: 74, state: 'Balanced' },
    { name: 'Solar Plexus (Manipura)', balanceScore: 70, state: 'Balanced' },
    { name: 'Heart (Anahata)', balanceScore: 84, state: 'Balanced' },
    { name: 'Throat (Vishuddha)', balanceScore: 72, state: 'Balanced' },
    { name: 'Third Eye (Ajna)', balanceScore: 78, state: 'Balanced' },
    { name: 'Crown (Sahasrara)', balanceScore: 75, state: 'Balanced' },
  ],
};

export function SkillWorkbench({
  assessment,
  skills,
  lockedReport,
  currentUser,
  onSaveSkill,
  onConfirmSkillsBatch,
  onLockCoreAndSave,
  onFinalizeReport,
  onOpenReportPreview,
}: SkillWorkbenchProps) {
  const [activeSkill, setActiveSkill] = useState<SkillId>('face');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Local editable form state per skill
  const [faceForm, setFaceForm] = useState<FaceReadingData>(DEFAULT_FACE);
  const [palmForm, setPalmForm] = useState<PalmReadingData>(DEFAULT_PALM);
  const [hwForm, setHwForm] = useState<HandwritingData>(DEFAULT_HANDWRITING);
  const [astroForm, setAstroForm] = useState<AstrologyData | null>(null);
  const [voiceForm, setVoiceForm] = useState<VoiceAcousticData>(DEFAULT_VOICE);
  const [chakraForm, setChakraForm] = useState<ChakraData>(DEFAULT_CHAKRA);
  const [notesBySkill, setNotesBySkill] = useState<Record<SkillId, string>>({
    face: '',
    palm: '',
    handwriting: '',
    astrology: '',
    voice: '',
    chakra: '',
  });

  // Stored CRM media + local previews (synced with /assessments/{id}/media)
  const [crmMedia, setCrmMedia] = useState<Partial<Record<AssessmentMediaId, AssessmentMediaRecord>>>({});
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [zoomedMedia, setZoomedMedia] = useState<AssessmentMediaRecord | null>(null);
  const [imageUploads, setImageUploads] = useState<
    Partial<Record<'face' | 'palm' | 'handwriting', { base64: string; mimeType: string; previewUrl: string }>>
  >({});

  // Audio recording state
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Phrasing draft editing
  const [editablePhrasing, setEditablePhrasing] = useState<LockedReportDocument['phrasing'] | null>(
    lockedReport?.phrasing ?? null
  );

  // Load client media attachments from Firestore whenever assessment changes
  useEffect(() => {
    let cancelled = false;
    setLoadingMedia(true);
    AssessmentRepository.getAssessmentMedia(assessment.id)
      .then((records) => {
        if (cancelled) return;
        setCrmMedia(records);

        const toUploadEntry = (rec?: AssessmentMediaRecord) => {
          if (!rec || !rec.dataUrl.startsWith('data:image/')) return undefined;
          const commaIdx = rec.dataUrl.indexOf(',');
          if (commaIdx < 0) return undefined;
          return {
            base64: rec.dataUrl.slice(commaIdx + 1),
            mimeType: rec.mimeType || 'image/jpeg',
            previewUrl: rec.dataUrl,
          };
        };

        const nextUploads: Partial<
          Record<'face' | 'palm' | 'handwriting', { base64: string; mimeType: string; previewUrl: string }>
        > = {};
        const faceRec = toUploadEntry(records.face);
        const palmRec = toUploadEntry(records.palm_front || records.palm_secondary);
        const hwRec = toUploadEntry(records.handwriting);
        if (faceRec) nextUploads.face = faceRec;
        if (palmRec) nextUploads.palm = palmRec;
        if (hwRec) nextUploads.handwriting = hwRec;
        setImageUploads(nextUploads);
      })
      .catch(() => {
        if (!cancelled) {
          setCrmMedia({});
          setImageUploads({});
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assessment.id]);

  // Sync Firestore skills into local form state when assessment changes
  useEffect(() => {
    const astroRec = skills.astrology?.structuredData as unknown as AstrologyData | undefined;
    if (astroRec?.sunSign) setAstroForm(astroRec);
    else setAstroForm(null);

    const chartFallbacks = astroRec?.sunSign ? deriveAstrologyAlignedDrafts(astroRec) : null;

    const faceRec = skills.face?.structuredData as unknown as FaceReadingData | undefined;
    if (faceRec?.upperZone) setFaceForm(faceRec);
    else setFaceForm(chartFallbacks?.face || DEFAULT_FACE);

    const palmRec = skills.palm?.structuredData as unknown as PalmReadingData | undefined;
    if (palmRec?.handElement) setPalmForm(palmRec);
    else setPalmForm(chartFallbacks?.palm || DEFAULT_PALM);

    const hwRec = skills.handwriting?.structuredData as unknown as HandwritingData | undefined;
    if (hwRec?.topMargin) setHwForm(hwRec);
    else setHwForm(chartFallbacks?.handwriting || DEFAULT_HANDWRITING);

    const voiceRec = skills.voice?.structuredData as unknown as VoiceAcousticData | undefined;
    if (typeof voiceRec?.pitchHzMean === 'number') setVoiceForm(voiceRec);
    else setVoiceForm(DEFAULT_VOICE);

    const chakraRec = skills.chakra?.structuredData as unknown as ChakraData | undefined;
    if (typeof chakraRec?.provided === 'boolean') setChakraForm(chakraRec);
    else setChakraForm(DEFAULT_CHAKRA);

    setNotesBySkill({
      face: skills.face?.verifiedNotes || '',
      palm: skills.palm?.verifiedNotes || '',
      handwriting: skills.handwriting?.verifiedNotes || '',
      astrology: skills.astrology?.verifiedNotes || '',
      voice: skills.voice?.verifiedNotes || '',
      chakra: skills.chakra?.verifiedNotes || '',
    });
  }, [assessment.id, skills]);

  useEffect(() => {
    setEditablePhrasing(lockedReport?.phrasing ?? null);
  }, [lockedReport]);

  const isLockedFinal =
    assessment.stage === 'finalized' &&
    currentUser.role !== 'admin' &&
    currentUser.role !== 'super_admin';
  const coreSkillIds: SkillId[] = ['face', 'palm', 'handwriting', 'astrology', 'voice'];
  const confirmedCoreCount = coreSkillIds.filter(
    (id) => skills[id]?.status === 'confirmed'
  ).length;
  const allFiveConfirmed = confirmedCoreCount === 5;

  const getStructuredDataForSkill = (id: SkillId): Record<string, unknown> => {
    switch (id) {
      case 'face':
        return faceForm as unknown as Record<string, unknown>;
      case 'palm':
        return palmForm as unknown as Record<string, unknown>;
      case 'handwriting':
        return hwForm as unknown as Record<string, unknown>;
      case 'astrology':
        return (astroForm || {}) as unknown as Record<string, unknown>;
      case 'voice':
        return voiceForm as unknown as Record<string, unknown>;
      case 'chakra':
        return chakraForm as unknown as Record<string, unknown>;
    }
  };

  const handleConfirmAllReviewed = async () => {
    setErrorBanner(null);
    setStatusMessage(null);
    if (!astroForm) {
      setErrorBanner('Run the deterministic Astrology engine (04. Astrology) before confirming all modules.');
      return;
    }

    setBusyAction('confirm_all');
    try {
      const targets: SkillId[] = ['face', 'palm', 'handwriting', 'astrology', 'voice'];
      const batchRecords: SkillVerificationRecord[] = targets.map((id) => ({
        skillId: id,
        status: 'confirmed',
        structuredData: getStructuredDataForSkill(id),
        verifiedNotes: notesBySkill[id] || '',
        confirmedByUid: currentUser.uid,
        confirmedByName: currentUser.displayName,
      }));
      if (chakraForm.provided) {
        batchRecords.push({
          skillId: 'chakra',
          status: 'confirmed',
          structuredData: getStructuredDataForSkill('chakra'),
          verifiedNotes: notesBySkill.chakra || chakraForm.notes || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        });
      }
      await onConfirmSkillsBatch(batchRecords);
      setStatusMessage(`All 5 core modules confirmed by ${currentUser.displayName}. You can now compile & lock the core.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to confirm all modules.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSkillStatus = async (
    skillId: SkillId,
    targetStatus: 'draft' | 'confirmed'
  ) => {
    setErrorBanner(null);
    setStatusMessage(null);

    if (skillId === 'astrology' && targetStatus === 'confirmed' && !astroForm) {
      setErrorBanner('Run the deterministic Ephemeris engine first before confirming Astrology.');
      return;
    }

    setBusyAction(`save_${skillId}`);
    try {
      const nextConfirmedCount = coreSkillIds.filter((id) =>
        id === skillId ? targetStatus === 'confirmed' : skills[id]?.status === 'confirmed'
      ).length;

      await onSaveSkill(
        {
          skillId,
          status: targetStatus,
          structuredData: getStructuredDataForSkill(skillId),
          verifiedNotes: notesBySkill[skillId] || '',
          confirmedByUid: targetStatus === 'confirmed' ? currentUser.uid : '',
          confirmedByName: targetStatus === 'confirmed' ? currentUser.displayName : '',
        },
        nextConfirmedCount
      );

      setStatusMessage(
        targetStatus === 'confirmed'
          ? `${skillId.toUpperCase()} module confirmed and locked by ${currentUser.displayName}.`
          : `${skillId.toUpperCase()} draft saved.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save skill verification.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImageFileSelect = async (
    skillId: 'face' | 'palm' | 'handwriting',
    file: File | undefined
  ) => {
    if (!file) return;
    setErrorBanner(null);
    try {
      const compressed = await compressImageFile(file, 960, 0.8);
      setImageUploads((prev) => ({
        ...prev,
        [skillId]: {
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          previewUrl: compressed.dataUrl,
        },
      }));
      const mediaId: AssessmentMediaId = skillId === 'palm' ? 'palm_front' : skillId;
      await AssessmentRepository.saveAssessmentMediaItem(assessment.id, {
        mediaId,
        fileName: compressed.fileName,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
      });
      setCrmMedia((prev) => ({
        ...prev,
        [mediaId]: {
          mediaId,
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          dataUrl: compressed.dataUrl,
          uploadedAt: new Date().toISOString(),
        },
      }));

      setBusyAction(`analyze_${skillId}`);
      try {
        const result = await ApiClient.analyzeModalityImage({
          skillId,
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        });
        if (skillId === 'face') setFaceForm(result.structuredDraft as FaceReadingData);
        if (skillId === 'palm') setPalmForm(result.structuredDraft as PalmReadingData);
        if (skillId === 'handwriting') setHwForm(result.structuredDraft as HandwritingData);
        setNotesBySkill((prev) => ({
          ...prev,
          [skillId]: `Extracted: ${result.practitionerNote}`,
        }));
        setStatusMessage(`Extracted ${skillId} features from "${compressed.fileName}". Review and click Save / Confirm.`);
      } catch (analysisErr) {
        setErrorBanner(
          analysisErr instanceof Error
            ? `Image saved, but automated analysis failed: ${analysisErr.message}`
            : 'Image saved, but automated analysis failed.'
        );
      } finally {
        setBusyAction(null);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to read or save image.');
    }
  };

  const handleRunAstrology = async () => {
    setErrorBanner(null);
    setStatusMessage(null);
    setBusyAction('astrology');
    try {
      const data = await ApiClient.calculateAstrology({
        birthDate: assessment.birthDate,
        birthTime: assessment.birthTime,
        latitude: assessment.latitude,
        longitude: assessment.longitude,
        timezoneOffset: assessment.timezoneOffset,
      });
      setAstroForm(data);
      setStatusMessage(
        `Deterministic chart computed: Sun ${data.sunSign}, Moon ${data.moonSign}, Ascendant ${data.ascendantSign} (${data.nakshatra}).`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Ephemeris computation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAudioBlob = async (blob: Blob) => {
    setErrorBanner(null);
    setBusyAction('voice_analyze');
    try {
      const metrics = await AudioAnalyzer.analyzeAudioBlob(blob);
      setVoiceForm(metrics);
      setStatusMessage(
        `Extracted acoustic profile (${metrics.durationSeconds}s · ${metrics.pitchHzMean} Hz mean · ${metrics.vocalProfileLabel}).`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Unable to decode audio sample. Try WAV, MP3, or live microphone capture.'
      );
    } finally {
      setBusyAction(null);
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
        void handleAudioBlob(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorBanner('Microphone permission was denied or unavailable. Upload an audio file instead.');
    }
  };

  const handleCompileLockedCore = async () => {
    if (!allFiveConfirmed || !astroForm) {
      setErrorBanner('Confirm all 5 core skills before locking the deterministic report core.');
      return;
    }
    setErrorBanner(null);
    setStatusMessage(null);
    setBusyAction('compile_core');
    try {
      const { coreData, integrityHash } = await ApiClient.compileLockedCore({
        face: faceForm,
        palm: palmForm,
        handwriting: hwForm,
        astrology: astroForm,
        voice: voiceForm,
        chakra: chakraForm,
      });

      const refreshedPhrasing = buildDeterministicPhrasing(
        assessment.clientName,
        coreData,
        notesBySkill
      );

      setEditablePhrasing(refreshedPhrasing);
      await onLockCoreAndSave(
        {
          reportId: 'current',
          status: 'core_locked',
          integrityHash,
          coreData,
          phrasing: refreshedPhrasing,
          lockedByUid: currentUser.uid,
          lockedByName: currentUser.displayName,
        },
        Boolean(lockedReport)
      );

      setStatusMessage(
        `Deterministic Core & narrative locked (${coreData.birdCombinationLabel} · Hash ${integrityHash.slice(0, 12)}). Ready for review or A4 export.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Core compilation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRebuildNarrativeFromRulebooks = async () => {
    if (!lockedReport) return;
    setErrorBanner(null);
    setStatusMessage(null);
    setBusyAction('phrase_rulebook');
    try {
      const phrasing = await ApiClient.phraseLockedReport({
        clientName: assessment.clientName,
        gender: assessment.gender,
        coreData: lockedReport.coreData,
        skillInputs: {
          face: faceForm,
          palm: palmForm,
          handwriting: hwForm,
          astrology: astroForm || undefined,
          voice: voiceForm,
          chakra: chakraForm,
          notesBySkill,
        },
      });

      setEditablePhrasing(phrasing);
      await onLockCoreAndSave(
        {
          reportId: 'current',
          status: 'core_locked',
          integrityHash: lockedReport.integrityHash,
          coreData: lockedReport.coreData,
          phrasing,
          lockedByUid: currentUser.uid,
          lockedByName: currentUser.displayName,
        },
        true
      );
      setStatusMessage(
        'Report narrative regenerated from EKASA skill rulebooks and locked measurements.'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to regenerate narrative.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateEkasaGlobalReport = async () => {
    setErrorBanner(null);
    setStatusMessage(null);
    setBusyAction('generate_ekasa_report');
    try {
      const result = await ApiClient.processAndGenerateReport({
        clientName: assessment.clientName,
        gender: assessment.gender,
        birthDetails: {
          birthDate: assessment.birthDate,
          birthTime: assessment.birthTime,
          latitude: assessment.latitude,
          longitude: assessment.longitude,
          timezoneOffset: assessment.timezoneOffset,
        },
        inputs: {
          face: faceForm,
          palm: palmForm,
          handwriting: hwForm,
          astrology: astroForm,
          voice: voiceForm,
          chakra: chakraForm,
        },
        notesBySkill,
        recomputeAstrology: !astroForm,
      });

      const resolvedFace = result.resolvedSkills.face;
      const resolvedPalm = result.resolvedSkills.palm;
      const resolvedHw = result.resolvedSkills.handwriting;
      const resolvedAstro = result.resolvedSkills.astrology;
      const resolvedVoice = result.resolvedSkills.voice;
      const resolvedChakra = result.resolvedSkills.chakra;

      setFaceForm(resolvedFace);
      setPalmForm(resolvedPalm);
      setHwForm(resolvedHw);
      setAstroForm(resolvedAstro);
      setVoiceForm(resolvedVoice);
      setChakraForm(resolvedChakra);

      const batchSkills: SkillVerificationRecord[] = [
        {
          skillId: 'face',
          status: 'confirmed',
          structuredData: resolvedFace as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.face || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
        {
          skillId: 'palm',
          status: 'confirmed',
          structuredData: resolvedPalm as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.palm || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
        {
          skillId: 'handwriting',
          status: 'confirmed',
          structuredData: resolvedHw as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.handwriting || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
        {
          skillId: 'astrology',
          status: 'confirmed',
          structuredData: resolvedAstro as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.astrology || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
        {
          skillId: 'voice',
          status: 'confirmed',
          structuredData: resolvedVoice as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.voice || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
      ];
      if (resolvedChakra.provided) {
        batchSkills.push({
          skillId: 'chakra',
          status: 'confirmed',
          structuredData: resolvedChakra as unknown as Record<string, unknown>,
          verifiedNotes: notesBySkill.chakra || resolvedChakra.notes || '',
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        });
      }

      await onConfirmSkillsBatch(batchSkills);

      const finalPhrasing =
        result.phrasing ||
        buildDeterministicPhrasing(assessment.clientName, result.coreData, notesBySkill);

      setEditablePhrasing(finalPhrasing);
      await onLockCoreAndSave(
        {
          reportId: 'current',
          status: 'core_locked',
          integrityHash: result.integrityHash,
          coreData: result.coreData,
          phrasing: finalPhrasing,
          lockedByUid: currentUser.uid,
          lockedByName: currentUser.displayName,
        },
        Boolean(lockedReport)
      );

      setStatusMessage(
        `EKASA Report generated from verified client skills (${result.coreData.birdCombinationLabel} · Hash ${result.integrityHash.slice(0, 10)}). Opening A4 Report...`
      );
      onOpenReportPreview();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadGeniusInsights = async (file: File | undefined) => {
    if (!file) return;
    setErrorBanner(null);
    setStatusMessage(null);
    setBusyAction('parse_genius');
    try {
      let chakraParsed: ChakraData;
      if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)) {
        const compressed = await compressImageFile(file, 960, 0.8);
        await AssessmentRepository.saveAssessmentMediaItem(assessment.id, {
          mediaId: 'genius_insights',
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          dataUrl: compressed.dataUrl,
        });
        setCrmMedia((prev) => ({
          ...prev,
          genius_insights: {
            mediaId: 'genius_insights',
            fileName: compressed.fileName,
            mimeType: compressed.mimeType,
            dataUrl: compressed.dataUrl,
            uploadedAt: new Date().toISOString(),
          },
        }));
        chakraParsed = await ApiClient.parseGeniusInsightsReport({
          fileName: compressed.fileName,
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        });
      } else {
        const textContent = await file.text();
        chakraParsed = await ApiClient.parseGeniusInsightsReport({
          fileName: file.name,
          textContent: textContent.slice(0, 45000),
        });
      }
      setChakraForm(chakraParsed);
      setNotesBySkill((prev) => ({
        ...prev,
        chakra: chakraParsed.notes,
      }));
      await onSaveSkill(
        {
          skillId: 'chakra',
          status: 'confirmed',
          structuredData: chakraParsed as unknown as Record<string, unknown>,
          verifiedNotes: chakraParsed.notes,
          confirmedByUid: currentUser.uid,
          confirmedByName: currentUser.displayName,
        },
        confirmedCoreCount
      );
      setStatusMessage(
        `Genius Insights "${file.name}" saved & Chakra energy matrix updated.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to parse Genius Insights file.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinalize = async () => {
    if (!lockedReport || !editablePhrasing) return;
    setErrorBanner(null);
    setBusyAction('finalize');
    try {
      await onFinalizeReport(editablePhrasing);
      setStatusMessage('Report finalized and pushed to Client Information & Counselling Portal.');
      onOpenReportPreview();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Finalization failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Stage Progress */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
              <span>{assessment.clientCode}</span>
              <span aria-hidden="true">·</span>
              <span>{assessment.birthDate} {assessment.birthTime}</span>
              <span aria-hidden="true">·</span>
              <span>{assessment.birthPlace}</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900 mt-1">
              {assessment.clientName} — Verification Workbench
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isLockedFinal && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleGenerateEkasaGlobalReport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'generate_ekasa_report'
                    ? 'Processing Skills & Generating Report...'
                    : 'Process Skills & Generate EKASA Report'}
                </span>
              </button>
            )}
            {!allFiveConfirmed && !isLockedFinal && astroForm && (
              <button
                type="button"
                disabled={busyAction === 'confirm_all'}
                onClick={() => void handleConfirmAllReviewed()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>{busyAction === 'confirm_all' ? 'Confirming...' : 'Confirm All Reviewed (5/5)'}</span>
              </button>
            )}
            {lockedReport && (
              <button
                type="button"
                onClick={onOpenReportPreview}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Open A4 Report</span>
              </button>
            )}
            <div className="text-xs font-mono text-slate-600 tabular-nums">
              Confirmed: {confirmedCoreCount}/5
            </div>
          </div>
        </div>

        {/* 4-Stage Pipeline Indicator */}
        <div className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-700 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>1. Client Intake Logged</span>
          </div>
          <div
            className={`flex items-center gap-2 font-medium ${
              allFiveConfirmed ? 'text-emerald-700' : 'text-[#1E3A5F]'
            }`}
          >
            {allFiveConfirmed ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <CircleDot className="w-4 h-4 shrink-0" />
            )}
            <span>2. Five-Skill Verification ({confirmedCoreCount}/5)</span>
          </div>
          <div
            className={`flex items-center gap-2 font-medium ${
              lockedReport ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {lockedReport ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 shrink-0" />
            )}
            <span>3. Deterministic Core Lock</span>
          </div>
          <div
            className={`flex items-center gap-2 font-medium ${
              assessment.stage === 'finalized' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {assessment.stage === 'finalized' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            )}
            <span>4. Narrative &amp; Final Sign-Off</span>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-md bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Client Uploaded Photos & Diagnostic Scans Reference */}
      {(loadingMedia || Object.keys(crmMedia).length > 0) && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <ImageIcon className="w-4 h-4 text-[#1E3A5F]" />
              <span>
                Client Uploaded Photos &amp; Scans ({Object.keys(crmMedia).length})
              </span>
            </div>
            {loadingMedia && (
              <span className="text-[11px] text-slate-500">Loading client media...</span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {(
              [
                { id: 'face', label: 'Face Portrait' },
                { id: 'palm_front', label: 'Right / Front Palm' },
                { id: 'palm_secondary', label: 'Left / Secondary Palm' },
                { id: 'handwriting', label: 'Handwriting Sample' },
                { id: 'genius_insights', label: 'Genius Insights Scan' },
              ] as Array<{ id: AssessmentMediaId; label: string }>
            )
              .map((slot) => ({ ...slot, rec: crmMedia[slot.id] }))
              .filter((entry) => Boolean(entry.rec))
              .map(({ id, label, rec }) => {
                if (!rec) return null;
                const isImg = rec.dataUrl.startsWith('data:image/');
                return (
                  <div
                    key={id}
                    className="border border-slate-200 rounded-md overflow-hidden bg-slate-50 flex flex-col"
                  >
                    {isImg ? (
                      <button
                        type="button"
                        onClick={() => setZoomedMedia(rec)}
                        className="group relative aspect-video w-full bg-slate-100 overflow-hidden"
                      >
                        <img
                          src={rec.dataUrl}
                          alt={label}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/35 transition-colors flex items-center justify-center">
                          <Eye className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </button>
                    ) : (
                      <div className="aspect-video w-full bg-slate-100 flex items-center justify-center text-[11px] font-mono text-slate-600">
                        Data File
                      </div>
                    )}
                    <div className="px-2.5 py-1.5 bg-white border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-800 truncate">
                        {label}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{rec.fileName}</div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Skill Selector & Active Module Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Skill Rail */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {CORE_SKILLS.map((item) => {
            const rec = skills[item.id];
            const isConfirmed = rec?.status === 'confirmed';
            const isActive = activeSkill === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSkill(item.id)}
                className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                  isActive ? 'bg-slate-100 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{item.label}</div>
                  <div className="text-xs text-slate-500 truncate">{item.subtitle}</div>
                </div>
                <span
                  className={`text-xs font-medium shrink-0 ${
                    isConfirmed
                      ? 'text-emerald-700'
                      : rec?.status === 'draft'
                        ? 'text-amber-700'
                        : 'text-slate-400'
                  }`}
                >
                  {isConfirmed ? 'Confirmed' : rec?.status === 'draft' ? 'Draft' : 'Pending'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Skill Form */}
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {isLockedFinal && (
            <div className="p-3 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-700">
              This dossier is finalized. Only a Practice Administrator can modify locked skill inputs.
            </div>
          )}

          {(() => {
            const activeAmbiguity =
              activeSkill === 'face'
                ? faceForm.ambiguityFlag
                : activeSkill === 'palm'
                  ? palmForm.ambiguityFlag
                  : activeSkill === 'handwriting'
                    ? hwForm.ambiguityFlag
                    : undefined;
            if (!activeAmbiguity) return null;
            return (
              <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <span className="font-semibold">Ambiguity Flag for Counsellor Review: </span>
                  <span>{activeAmbiguity}</span>
                </div>
              </div>
            );
          })()}

          {/* FACE READING */}
          {activeSkill === 'face' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Face Reading (Mianxiang Physiognomy)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Verify Upper, Middle, and Lower facial zone proportions before locking.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImageFileSelect('face', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              {imageUploads.face && (
                <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomedMedia({
                        mediaId: 'face',
                        fileName: crmMedia.face?.fileName || 'face-portrait.jpg',
                        mimeType: imageUploads.face!.mimeType,
                        dataUrl: imageUploads.face!.previewUrl,
                        uploadedAt: crmMedia.face?.uploadedAt || '',
                      })
                    }
                    className="shrink-0"
                    title="Click to inspect full image"
                  >
                    <img
                      src={imageUploads.face.previewUrl}
                      alt="Uploaded client face reference"
                      className="w-20 h-20 object-cover rounded border border-slate-200 hover:opacity-90"
                    />
                  </button>
                  <div className="text-xs text-slate-600">
                    Client face portrait synced in CRM dossier for practitioner rulebook inspection. Click thumbnail to zoom.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Upper Zone (Forehead)</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.upperZone}
                    onChange={(e) => setFaceForm({ ...faceForm, upperZone: e.target.value as FaceReadingData['upperZone'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="broad_expansive">Broad &amp; Expansive (Conceptual)</option>
                    <option value="balanced_smooth">Balanced &amp; Smooth (Harmonious)</option>
                    <option value="compact_focused">Compact &amp; Focused (Tactical)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Middle Zone (Cheeks &amp; Bridge)</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.middleZone}
                    onChange={(e) => setFaceForm({ ...faceForm, middleZone: e.target.value as FaceReadingData['middleZone'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="prominent_cheekbones">Prominent Cheekbones (Executive Drive)</option>
                    <option value="harmonious_bridge">Harmonious Bridge (Relational Balance)</option>
                    <option value="refined_delicate">Refined &amp; Delicate (Observant)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lower Zone (Jaw &amp; Chin)</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.lowerZone}
                    onChange={(e) => setFaceForm({ ...faceForm, lowerZone: e.target.value as FaceReadingData['lowerZone'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="strong_jawline">Strong Jawline (Execution Stamina)</option>
                    <option value="rounded_empathetic">Rounded Empathetic (Nurturing)</option>
                    <option value="tapered_expressive">Tapered Expressive (Communicative)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Eye Expression</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.eyeExpression}
                    onChange={(e) => setFaceForm({ ...faceForm, eyeExpression: e.target.value as FaceReadingData['eyeExpression'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="calm_receptive">Calm &amp; Receptive (Dove)</option>
                    <option value="piercing_analytical">Piercing &amp; Analytical (Eagle)</option>
                    <option value="warm_radiant">Warm &amp; Radiant (Peacock)</option>
                    <option value="steady_observant">Steady &amp; Observant (Owl)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Forehead Clarity</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.foreheadClarity}
                    onChange={(e) => setFaceForm({ ...faceForm, foreheadClarity: e.target.value as FaceReadingData['foreheadClarity'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="clear_open">Clear &amp; Open</option>
                    <option value="lined_contemplative">Lined &amp; Contemplative</option>
                    <option value="high_imaginative">High &amp; Imaginative</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Constitutional Type (Husen Skill)</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.constitutionalType || ''}
                    onChange={(e) =>
                      setFaceForm({
                        ...faceForm,
                        constitutionalType: (e.target.value || undefined) as FaceReadingData['constitutionalType'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Auto / Combined Balance</option>
                    <option value="Mental">Mental Type (Triangle · Analytical &amp; Conceptual)</option>
                    <option value="Motive">Motive Type (Rectangle · Sequential &amp; Action)</option>
                    <option value="Vital">Vital Type (Circle · Relational &amp; Warm)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Facial Profile &amp; Nose Form</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={isLockedFinal}
                      value={faceForm.facialProfile || ''}
                      onChange={(e) =>
                        setFaceForm({
                          ...faceForm,
                          facialProfile: (e.target.value || undefined) as FaceReadingData['facialProfile'],
                        })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md"
                    >
                      <option value="">Profile: Plain/Auto</option>
                      <option value="Convex">Convex (Action)</option>
                      <option value="Concave">Concave (Thoughtful)</option>
                      <option value="Plain">Plain (Balanced)</option>
                    </select>
                    <select
                      disabled={isLockedFinal}
                      value={faceForm.noseType || ''}
                      onChange={(e) =>
                        setFaceForm({
                          ...faceForm,
                          noseType: (e.target.value || undefined) as FaceReadingData['noseType'],
                        })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md"
                    >
                      <option value="">Nose: Balanced</option>
                      <option value="Roman">Roman (Executive)</option>
                      <option value="Greek">Greek (Aesthetic)</option>
                      <option value="Broad">Broad (Philosophic)</option>
                      <option value="Straight">Straight</option>
                      <option value="Snub">Snub</option>
                    </select>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verified Temperament Signal</label>
                  <select
                    disabled={isLockedFinal}
                    value={faceForm.primaryTemperamentSignal}
                    onChange={(e) => setFaceForm({ ...faceForm, primaryTemperamentSignal: e.target.value as BirdType })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-medium"
                  >
                    <option value="Dove">Dove</option>
                    <option value="Eagle">Eagle</option>
                    <option value="Owl">Owl</option>
                    <option value="Peacock">Peacock</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* PALM READING */}
          {activeSkill === 'palm' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Palm Reading (Chiromancy Ruleset)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Classify elemental hand shape, four major lines, and dominant planetary mount.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Palm</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImageFileSelect('palm', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              {imageUploads.palm && (
                <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomedMedia({
                        mediaId: 'palm_front',
                        fileName: crmMedia.palm_front?.fileName || crmMedia.palm_secondary?.fileName || 'palm-scan.jpg',
                        mimeType: imageUploads.palm!.mimeType,
                        dataUrl: imageUploads.palm!.previewUrl,
                        uploadedAt: crmMedia.palm_front?.uploadedAt || '',
                      })
                    }
                    className="shrink-0"
                    title="Click to inspect full image"
                  >
                    <img
                      src={imageUploads.palm.previewUrl}
                      alt="Uploaded client palm reference"
                      className="w-20 h-20 object-cover rounded border border-slate-200 hover:opacity-90"
                    />
                  </button>
                  <div className="text-xs text-slate-600">
                    Client palm image synced in CRM dossier for practitioner chiromancy inspection. Click thumbnail to zoom.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hand Element</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.handElement}
                    onChange={(e) => setPalmForm({ ...palmForm, handElement: e.target.value as PalmReadingData['handElement'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="Water">Water (Intuitive / Relational)</option>
                    <option value="Earth">Earth (Grounded / Practical)</option>
                    <option value="Air">Air (Analytical / Communicative)</option>
                    <option value="Fire">Fire (Decisive / Visionary)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Heart Line</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.heartLine}
                    onChange={(e) => setPalmForm({ ...palmForm, heartLine: e.target.value as PalmReadingData['heartLine'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="deep_curved_warm">Deep &amp; Curved (Warm Empathy)</option>
                    <option value="straight_measured">Straight &amp; Measured (Objective)</option>
                    <option value="chained_sensitive">Chained / Fine (Sensitive)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Head Line</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.headLine}
                    onChange={(e) => setPalmForm({ ...palmForm, headLine: e.target.value as PalmReadingData['headLine'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="long_sloping_creative">Long &amp; Sloping (Imaginative)</option>
                    <option value="straight_practical">Straight &amp; Practical (Linear Logic)</option>
                    <option value="forked_versatile">Forked (Dual Analytical-Creative)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Life Line</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.lifeLine}
                    onChange={(e) => setPalmForm({ ...palmForm, lifeLine: e.target.value as PalmReadingData['lifeLine'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="wide_sweeping_vital">Wide &amp; Sweeping (Steady Vitality)</option>
                    <option value="close_steady_cautious">Close &amp; Steady (Cautious Pacing)</option>
                    <option value="chained_adaptive">Chained (Adaptive Transitions)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fate Line</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.fateLine}
                    onChange={(e) => setPalmForm({ ...palmForm, fateLine: e.target.value as PalmReadingData['fateLine'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="clear_anchored">Clear &amp; Anchored</option>
                    <option value="branching_multi_path">Branching Multi-Path</option>
                    <option value="subtle_self_directed">Subtle &amp; Self-Directed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dominant Mount</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.dominantMount}
                    onChange={(e) => setPalmForm({ ...palmForm, dominantMount: e.target.value as PalmReadingData['dominantMount'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="Luna">Luna (Imagination &amp; Empathy)</option>
                    <option value="Venus">Venus (Warmth &amp; Harmony)</option>
                    <option value="Jupiter">Jupiter (Leadership &amp; Ambition)</option>
                    <option value="Saturn">Saturn (Discipline &amp; Structure)</option>
                    <option value="Apollo">Apollo (Expression &amp; Creativity)</option>
                    <option value="Mercury">Mercury (Communication &amp; Strategy)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cheiro Hand Type (Cheirognomy)</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.cheiroHandType || ''}
                    onChange={(e) =>
                      setPalmForm({
                        ...palmForm,
                        cheiroHandType: (e.target.value || undefined) as PalmReadingData['cheiroHandType'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Auto from Element</option>
                    <option value="Square">Square (Methodical &amp; Logical)</option>
                    <option value="Philosophic">Philosophic (Analytical &amp; Deep)</option>
                    <option value="Spatulate">Spatulate (Inventive &amp; Active)</option>
                    <option value="Conic">Conic (Artistic &amp; Emotional)</option>
                    <option value="Psychic">Psychic (Intuitive &amp; Idealistic)</option>
                    <option value="Mixed">Mixed (Versatile)</option>
                    <option value="Elementary">Elementary (Practical)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Handedness &amp; L/R Comparison</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={isLockedFinal}
                      value={palmForm.handedness || 'Right-Handed'}
                      onChange={(e) =>
                        setPalmForm({
                          ...palmForm,
                          handedness: e.target.value as PalmReadingData['handedness'],
                        })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md"
                    >
                      <option value="Right-Handed">Right-Handed</option>
                      <option value="Left-Handed">Left-Handed</option>
                    </select>
                    <select
                      disabled={isLockedFinal}
                      value={palmForm.handComparison || 'Consistent'}
                      onChange={(e) =>
                        setPalmForm({
                          ...palmForm,
                          handComparison: e.target.value as PalmReadingData['handComparison'],
                        })
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md"
                    >
                      <option value="Consistent">L/R Consistent</option>
                      <option value="Moderate_Change">Moderate Evolution</option>
                      <option value="Marked_Divergence">Marked L/R Change</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verified Temperament Signal</label>
                  <select
                    disabled={isLockedFinal}
                    value={palmForm.primaryTemperamentSignal}
                    onChange={(e) => setPalmForm({ ...palmForm, primaryTemperamentSignal: e.target.value as BirdType })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-medium"
                  >
                    <option value="Dove">Dove</option>
                    <option value="Eagle">Eagle</option>
                    <option value="Owl">Owl</option>
                    <option value="Peacock">Peacock</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* HANDWRITING ANALYSIS */}
          {activeSkill === 'handwriting' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Handwriting Analysis (Amend &amp; Ruiz Graphology)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Capture zones, connective forms, and 7 structural features. Section 12 renders as a cohesive synthesis paragraph.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Sample</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImageFileSelect('handwriting', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              {imageUploads.handwriting && (
                <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomedMedia({
                        mediaId: 'handwriting',
                        fileName: crmMedia.handwriting?.fileName || 'handwriting-sample.jpg',
                        mimeType: imageUploads.handwriting!.mimeType,
                        dataUrl: imageUploads.handwriting!.previewUrl,
                        uploadedAt: crmMedia.handwriting?.uploadedAt || '',
                      })
                    }
                    className="shrink-0"
                    title="Click to inspect full image"
                  >
                    <img
                      src={imageUploads.handwriting.previewUrl}
                      alt="Uploaded client handwriting sample"
                      className="w-28 h-20 object-cover rounded border border-slate-200 hover:opacity-90"
                    />
                  </button>
                  <div className="text-xs text-slate-600">
                    Client handwriting sample synced in CRM dossier for graphology rulebook inspection. Click thumbnail to zoom.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">1. Top Margin</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.topMargin}
                    onChange={(e) => setHwForm({ ...hwForm, topMargin: e.target.value as HandwritingData['topMargin'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="narrow">Narrow</option>
                    <option value="balanced">Balanced</option>
                    <option value="wide">Wide</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">2. Pen Pressure</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.penPressure}
                    onChange={(e) => setHwForm({ ...hwForm, penPressure: e.target.value as HandwritingData['penPressure'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="light">Light</option>
                    <option value="medium">Medium</option>
                    <option value="heavy">Heavy</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">3. Baseline Angle</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.baselineAngle}
                    onChange={(e) => setHwForm({ ...hwForm, baselineAngle: e.target.value as HandwritingData['baselineAngle'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="ascending">Ascending</option>
                    <option value="level">Level</option>
                    <option value="descending">Descending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">4. Letter Size</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.letterSize}
                    onChange={(e) => setHwForm({ ...hwForm, letterSize: e.target.value as HandwritingData['letterSize'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="large">Large</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">5. Line Spacing</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.lineSpacing}
                    onChange={(e) => setHwForm({ ...hwForm, lineSpacing: e.target.value as HandwritingData['lineSpacing'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="tight">Tight</option>
                    <option value="balanced">Balanced</option>
                    <option value="wide">Wide</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">6. Word Spacing</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.wordSpacing}
                    onChange={(e) => setHwForm({ ...hwForm, wordSpacing: e.target.value as HandwritingData['wordSpacing'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="close">Close</option>
                    <option value="balanced">Balanced</option>
                    <option value="wide">Wide</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">7. Slant Angle</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.slantAngle}
                    onChange={(e) => setHwForm({ ...hwForm, slantAngle: e.target.value as HandwritingData['slantAngle'] })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="left_reclined">Left Reclined</option>
                    <option value="vertical">Vertical</option>
                    <option value="right_inclined">Right Inclined</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">8. Dominant Vertical Zone</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.dominantZone || 'Balanced'}
                    onChange={(e) =>
                      setHwForm({ ...hwForm, dominantZone: e.target.value as HandwritingData['dominantZone'] })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="Balanced">Balanced Zones</option>
                    <option value="Upper">Upper Zone (Intellect &amp; Ideals)</option>
                    <option value="Middle">Middle Zone (Daily &amp; Social)</option>
                    <option value="Lower">Lower Zone (Execution &amp; Drive)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">9. Connective Form</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.connectiveForm || ''}
                    onChange={(e) =>
                      setHwForm({
                        ...hwForm,
                        connectiveForm: (e.target.value || undefined) as HandwritingData['connectiveForm'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Mixed / Standard</option>
                    <option value="Garlands">Garlands (Receptive &amp; Warm)</option>
                    <option value="Angles">Angles (Analytical &amp; Sharp)</option>
                    <option value="Arcades">Arcades (Protective &amp; Structured)</option>
                    <option value="Threads">Threads (Intuitive &amp; Lateral)</option>
                    <option value="Mixed">Mixed Connectives</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verified Temperament Signal</label>
                  <select
                    disabled={isLockedFinal}
                    value={hwForm.primaryTemperamentSignal}
                    onChange={(e) => setHwForm({ ...hwForm, primaryTemperamentSignal: e.target.value as BirdType })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-medium"
                  >
                    <option value="Dove">Dove</option>
                    <option value="Eagle">Eagle</option>
                    <option value="Owl">Owl</option>
                    <option value="Peacock">Peacock</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ASTROLOGY & NUMEROLOGY */}
          {activeSkill === 'astrology' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Deterministic Astrology &amp; Numerology Engine
                  </h2>
                  <p className="text-xs text-slate-500 font-mono">
                    {assessment.birthDate} · {assessment.birthTime} · {assessment.birthPlace}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'astrology' || isLockedFinal}
                  onClick={() => void handleRunAstrology()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>{busyAction === 'astrology' ? 'Computing...' : 'Compute Ephemeris & Dasha'}</span>
                </button>
              </div>

              {astroForm ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-xs text-slate-500">Sidereal Sun</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{astroForm.sunSign}</div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-xs text-slate-500">Sidereal Moon</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{astroForm.moonSign}</div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-xs text-slate-500">Ascendant</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{astroForm.ascendantSign}</div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-xs text-slate-500">Nakshatra</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {astroForm.nakshatra} (P{astroForm.nakshatraPada})
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-md overflow-hidden">
                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                        Planetary Degrees
                      </div>
                      <div className="divide-y divide-slate-200 text-xs">
                        {astroForm.planetaryPositions.map((p) => (
                          <div key={p.body} className="px-3 py-1.5 flex justify-between">
                            <span className="font-medium text-slate-700">{p.body}</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              {p.sign} {p.degree}°
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-md overflow-hidden">
                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                        Vimshottari Dasha (0–80 Years)
                      </div>
                      <div className="divide-y divide-slate-200 text-xs max-h-60 overflow-y-auto">
                        {astroForm.dashaTimeline.map((d) => (
                          <div key={`${d.planet}-${d.startAge}`} className="px-3 py-1.5 flex justify-between gap-2">
                            <span className="font-medium text-slate-800">{d.planet}</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              Age {d.startAge}–{d.endAge} ({d.startYear}–{d.endYear})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
                      <span className="font-semibold">Numerology:</span> Birth #{astroForm.numerology.birthNumber} · Life Path #{astroForm.numerology.lifePathNumber} · Lucky Numbers {astroForm.numerology.luckyNumbers.join(', ')}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Verified Temperament Signal</label>
                      <select
                        disabled={isLockedFinal}
                        value={astroForm.primaryTemperamentSignal}
                        onChange={(e) => setAstroForm({ ...astroForm, primaryTemperamentSignal: e.target.value as BirdType })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-medium"
                      >
                        <option value="Dove">Dove</option>
                        <option value="Eagle">Eagle</option>
                        <option value="Owl">Owl</option>
                        <option value="Peacock">Peacock</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 border border-dashed border-slate-300 rounded-md text-center text-xs text-slate-600">
                  Click &quot;Compute Ephemeris &amp; Dasha&quot; to run deterministic sidereal astrology and numerology calculations from the client&apos;s verified birth coordinates.
                </div>
              )}
            </div>
          )}

          {/* VOICE ACOUSTICS */}
          {activeSkill === 'voice' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Voice Acoustic Profiling
                  </h2>
                  <p className="text-xs text-slate-500">
                    Record a voice sample or upload audio (.wav / .mp3) to extract pitch, RMS, pause ratio, and onset rate.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isLockedFinal}
                    onClick={() => void handleToggleRecording()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      isRecording
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                    }`}
                  >
                    {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{isRecording ? 'Stop Recording' : 'Record Voice'}</span>
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Audio</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleAudioBlob(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Duration (sec)</label>
                  <input
                    type="number"
                    step="0.1"
                    disabled={isLockedFinal}
                    value={voiceForm.durationSeconds}
                    onChange={(e) => setVoiceForm({ ...voiceForm, durationSeconds: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pitch Mean (Hz)</label>
                  <input
                    type="number"
                    step="0.1"
                    disabled={isLockedFinal}
                    value={voiceForm.pitchHzMean}
                    onChange={(e) => setVoiceForm({ ...voiceForm, pitchHzMean: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pitch Std Dev (Hz)</label>
                  <input
                    type="number"
                    step="0.1"
                    disabled={isLockedFinal}
                    value={voiceForm.pitchHzStd}
                    onChange={(e) => setVoiceForm({ ...voiceForm, pitchHzStd: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Energy RMS</label>
                  <input
                    type="number"
                    step="0.001"
                    disabled={isLockedFinal}
                    value={voiceForm.energyRms}
                    onChange={(e) => setVoiceForm({ ...voiceForm, energyRms: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pause Ratio (0–1)</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={isLockedFinal}
                    value={voiceForm.pauseRatio}
                    onChange={(e) => setVoiceForm({ ...voiceForm, pauseRatio: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Onset Rate (/sec)</label>
                  <input
                    type="number"
                    step="0.1"
                    disabled={isLockedFinal}
                    value={voiceForm.onsetRatePerSec}
                    onChange={(e) => setVoiceForm({ ...voiceForm, onsetRatePerSec: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Spectral Centroid (Hz)</label>
                  <input
                    type="number"
                    step="1"
                    disabled={isLockedFinal}
                    value={voiceForm.spectralCentroidHz}
                    onChange={(e) => setVoiceForm({ ...voiceForm, spectralCentroidHz: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verified Temperament Signal</label>
                  <select
                    disabled={isLockedFinal}
                    value={voiceForm.primaryTemperamentSignal}
                    onChange={(e) => setVoiceForm({ ...voiceForm, primaryTemperamentSignal: e.target.value as BirdType })}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-medium"
                  >
                    <option value="Dove">Dove</option>
                    <option value="Eagle">Eagle</option>
                    <option value="Owl">Owl</option>
                    <option value="Peacock">Peacock</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* CHAKRA (OPTIONAL / GENIUS INSIGHTS) */}
          {activeSkill === 'chakra' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Chakra Analysis (Genius Insights Bio-Scan &amp; Section 13)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload a Genius Insights voice/bio-scan export to populate Chakra balance scores automatically, or edit scores manually.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'parse_genius'
                      ? 'Analyzing Genius Insights...'
                      : 'Upload Genius Insights File'}
                  </span>
                  <input
                    type="file"
                    accept=".txt,.csv,.json,.md,image/jpeg,image/png,image/webp"
                    disabled={isLockedFinal || busyAction === 'parse_genius'}
                    className="hidden"
                    onChange={(e) => void handleUploadGeniusInsights(e.target.files?.[0])}
                  />
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isLockedFinal}
                  checked={chakraForm.provided}
                  onChange={(e) => setChakraForm({ ...chakraForm, provided: e.target.checked })}
                  className="rounded border-slate-300 text-[#1E3A5F]"
                />
                <span>Chakra energetic scan measurements are available for this client</span>
              </label>

              {chakraForm.provided && chakraForm.centers && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {chakraForm.centers.map((center, idx) => (
                    <div key={center.name} className="p-3 border border-slate-200 rounded-md flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-slate-700">{center.name}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={isLockedFinal}
                        value={center.balanceScore}
                        onChange={(e) => {
                          const score = Math.max(0, Math.min(100, Number(e.target.value)));
                          const next = [...(chakraForm.centers || [])];
                          next[idx] = {
                            ...center,
                            balanceScore: score,
                            state: score >= 65 ? 'Balanced' : score >= 45 ? 'Underactive' : 'Overactive',
                          };
                          setChakraForm({ ...chakraForm, centers: next });
                        }}
                        className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded text-right"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Practitioner Verified Notes & Save / Confirm Controls */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Counsellor Observation Notes
              </label>
              <textarea
                rows={2}
                disabled={isLockedFinal}
                maxLength={VOLUMETRIC_LIMITS.VERIFIED_NOTES_MAX}
                value={notesBySkill[activeSkill] || ''}
                onChange={(e) =>
                  setNotesBySkill((prev) => ({ ...prev, [activeSkill]: e.target.value }))
                }
                placeholder="Document specific structural observations or verification remarks..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                {skills[activeSkill]?.status === 'confirmed'
                  ? `Confirmed by ${skills[activeSkill]?.confirmedByName}`
                  : 'Counsellor confirmation is required before locking the core report.'}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isLockedFinal || busyAction === `save_${activeSkill}`}
                  onClick={() => void handleSaveSkillStatus(activeSkill, 'draft')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={isLockedFinal || busyAction === `save_${activeSkill}`}
                  onClick={() => void handleSaveSkillStatus(activeSkill, 'confirmed')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Lock Skill</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stage 3 & 4: Deterministic Core Lock + Rulebook Narrative Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Deterministic Core Lock &amp; Rulebook Narrative
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Processes all client skills (Astrology ephemeris, Face, Palm, Graphology, Voice Acoustics &amp; Chakra), confirms modules, locks scores, and applies your SKILL.md rulebooks to generate the EKASA Report.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isLockedFinal || Boolean(busyAction)}
              onClick={() => void handleGenerateEkasaGlobalReport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'generate_ekasa_report'
                  ? 'Processing Skills & Generating Report...'
                  : 'Process Skills & Generate EKASA Report'}
              </span>
            </button>

            <button
              type="button"
              disabled={!allFiveConfirmed || isLockedFinal || Boolean(busyAction)}
              onClick={() => void handleCompileLockedCore()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'compile_core'
                  ? 'Locking Core...'
                  : lockedReport
                    ? 'Re-Compile Core'
                    : 'Compile & Lock Core'}
              </span>
            </button>

            {lockedReport && (
              <button
                type="button"
                disabled={isLockedFinal || Boolean(busyAction)}
                onClick={() => void handleRebuildNarrativeFromRulebooks()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'phrase_rulebook' ? 'Refreshing...' : 'Regenerate Narrative'}
                </span>
              </button>
            )}
          </div>
        </div>

        {lockedReport && (() => {
          const brain = resolveBrainDominance(lockedReport.coreData);
          const vak = resolveVakProfile(lockedReport.coreData);
          const learner = resolveLearnerPattern(lockedReport.coreData);
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-xs text-slate-500">Four-Bird Synthesis</div>
                  <div className="text-base font-semibold text-slate-900 mt-0.5">
                    {lockedReport.coreData.birdCombinationLabel}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-xs text-slate-500">IS / AS (Strength)</div>
                  <div className="text-base font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {lockedReport.coreData.iaceq.iq} / {lockedReport.coreData.iaceq.aq}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-xs text-slate-500">CS / ES (Strength)</div>
                  <div className="text-base font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {lockedReport.coreData.iaceq.cq} / {lockedReport.coreData.iaceq.eq}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-xs text-slate-500">Brain Dominance</div>
                  <div className="text-xs font-semibold text-slate-800 mt-1 tabular-nums">
                    L {brain.leftBrainPct}% · R {brain.rightBrainPct}% ({brain.dominantHemisphere})
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-xs text-slate-500">Core Integrity Hash</div>
                  <div className="text-xs font-mono text-slate-700 mt-1 truncate">
                    {lockedReport.integrityHash.slice(0, 18)}...
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500">Simultaneous VAK Learning Style</div>
                  <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    Visual {vak.visualPct}% · Auditory {vak.auditoryPct}% · Kinesthetic {vak.kinestheticPct}%
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500">Learner Pattern Classification</div>
                  <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {learner.primaryPattern} (Cognitive {learner.scores.cognitive}% · Affective {learner.scores.affective}% · Reflective {learner.scores.reflective}% · Integrative {learner.scores.integrative}%)
                  </div>
                </div>
              </div>

              {editablePhrasing && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Section 03 — Leadership Style Summary
                    </label>
                    <textarea
                      rows={2}
                      disabled={isLockedFinal}
                      value={editablePhrasing.leadershipSummary}
                      onChange={(e) =>
                        setEditablePhrasing({ ...editablePhrasing, leadershipSummary: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Section 12 — Handwriting Analysis (Single Cohesive Paragraph)
                    </label>
                    <textarea
                      rows={3}
                      disabled={isLockedFinal}
                      value={editablePhrasing.handwritingParagraph}
                      onChange={(e) =>
                        setEditablePhrasing({ ...editablePhrasing, handwritingParagraph: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div className="text-xs text-slate-500 font-mono">
                      Synthesis engine: {lockedReport.coreData.engineVersion}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={onOpenReportPreview}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        Open A4 Report
                      </button>
                    {assessment.stage !== 'finalized' && (
                      <button
                        type="button"
                        disabled={busyAction === 'finalize'}
                        onClick={() => void handleFinalize()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {busyAction === 'finalize'
                            ? 'Finalizing...'
                            : 'Finalize & Push to Counselling'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Lightbox Image Inspection Modal */}
      {zoomedMedia && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setZoomedMedia(null)}
        >
          <div
            className="bg-white rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900 font-mono">
                {zoomedMedia.fileName}
              </div>
              <button
                type="button"
                onClick={() => setZoomedMedia(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close image preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex-1 overflow-auto flex items-center justify-center">
              <img
                src={zoomedMedia.dataUrl}
                alt={zoomedMedia.fileName}
                className="max-w-full max-h-[72vh] object-contain rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

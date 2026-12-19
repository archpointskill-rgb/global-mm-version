import { useEffect, useState } from 'react';
import {
  Printer,
  Download,
  Copy,
  Check,
  ArrowLeft,
  Mail,
  FileCode2,
  CheckCircle2,
  RefreshCw,
  FileText,
  Pencil,
  Save,
  X,
  MessageSquare,
  LayoutTemplate,
} from 'lucide-react';
import type {
  ClientAssessment,
  DeliveryStatus,
  LockedReportDocument,
  PhrasedReportSections,
  SkillId,
  SkillVerificationRecord,
  FaceReadingData,
  PalmReadingData,
  HandwritingData,
  AstrologyData,
  VoiceAcousticData,
  ChakraData,
} from '../types/ekasa';
import { ReportExporter } from '../services/ReportExporter';
import { ApiClient } from '../services/ApiClient';
import { loadPracticeBranding, type PracticeBranding } from '../services/BrandingService';
import {
  formatStrengthText,
  resolveBrainDominance,
  resolveLearnerPattern,
  resolveVakProfile,
} from '../utils/ekasaReportHelpers';
import {
  BrainQuadrantsChart,
  ChakraEnergyChart,
  IacesRadarChart,
  LeadershipBarChart,
  LearnerPatternChart,
  VakTriBarChart,
} from './ExecutiveReportCharts';

interface ReportPreviewViewProps {
  assessment: ClientAssessment;
  report: LockedReportDocument | null;
  skills?: Partial<Record<SkillId, SkillVerificationRecord>>;
  onBackToWorkbench: () => void;
  onUpdateDeliveryStatus: (status: DeliveryStatus, clientEmail: string) => Promise<void>;
  onSavePhrasing?: (phrasing: PhrasedReportSections) => Promise<void>;
}

export function ReportPreviewView({
  assessment,
  report,
  skills,
  onBackToWorkbench,
  onUpdateDeliveryStatus,
  onSavePhrasing,
}: ReportPreviewViewProps) {
  const [copied, setCopied] = useState(false);
  const [emailInput, setEmailInput] = useState(assessment.clientEmail || '');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  const [regeneratingMode, setRegeneratingMode] = useState<'ai_hybrid' | 'deterministic' | null>(
    null
  );
  const [isEditingNarrative, setIsEditingNarrative] = useState(false);
  const [savingEdits, setSavingEdits] = useState(false);
  const [draftPhrasing, setDraftPhrasing] = useState<PhrasedReportSections | null>(
    report?.phrasing ?? null
  );
  const [viewMode, setViewMode] = useState<'full' | 'snapshot'>('full');
  const [branding, setBranding] = useState<PracticeBranding>(() => loadPracticeBranding());
  const [copiedShareMsg, setCopiedShareMsg] = useState(false);

  useEffect(() => {
    const syncBranding = () => setBranding(loadPracticeBranding());
    window.addEventListener('ekasa-branding-updated', syncBranding);
    return () => window.removeEventListener('ekasa-branding-updated', syncBranding);
  }, []);

  useEffect(() => {
    setDraftPhrasing(report?.phrasing ?? null);
    setIsEditingNarrative(false);
  }, [report?.integrityHash, report?.phrasing?.phrasedAtIso]);

  if (!report) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <h2 className="text-lg font-semibold text-slate-900">Report Not Compiled Yet</h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Open the Verification Workbench and click &quot;Process Skills &amp; Generate EKASA
          Report&quot; to compile the executive A4 advisory report.
        </p>
        <button
          type="button"
          onClick={onBackToWorkbench}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Workbench</span>
        </button>
      </div>
    );
  }

  const { coreData } = report;
  const activePhrasing = isEditingNarrative && draftPhrasing ? draftPhrasing : report.phrasing;
  const brain = resolveBrainDominance(coreData);
  const vak = resolveVakProfile(coreData);
  const learner = resolveLearnerPattern(coreData);

  const brainSummary = formatStrengthText(
    activePhrasing.brainDominanceSummary ||
      `${assessment.clientName} demonstrates a ${brain.dominantHemisphere} processing pattern (${brain.leftBrainPct}% Left Hemisphere · ${brain.rightBrainPct}% Right Hemisphere), led by ${brain.primaryQuadrant} and ${brain.secondaryQuadrant}. ${brain.skillBasis || ''}`
  );
  const vakSummary =
    activePhrasing.vakSummary ||
    `${assessment.clientName} absorbs and applies information simultaneously across Visual (${vak.visualPct}%), Auditory (${vak.auditoryPct}%), and Kinesthetic (${vak.kinestheticPct}%) channels, led by ${vak.primaryModality} and reinforced by ${vak.secondaryModality}. ${vak.skillBasis}`;
  const learnerSummary =
    activePhrasing.learnerPatternSummary ||
    `${assessment.clientName} is classified primarily as a ${learner.primaryPattern} (${learner.scores[learner.primaryPattern === 'Cognitive Learner' ? 'cognitive' : learner.primaryPattern === 'Affective Learner' ? 'affective' : learner.primaryPattern === 'Reflective Learner' ? 'reflective' : 'integrative']}%), supported by ${learner.secondaryPattern}. ${learner.skillBasis}`;

  const phrasingModeLabel =
    activePhrasing.phrasingMode === 'ai_hybrid'
      ? 'Personalized Narrative'
      : activePhrasing.phrasingMode === 'edited'
        ? 'Practitioner Edited'
        : 'Standard Template';

  const handleCopyCanvaBundle = async () => {
    const bundle = ReportExporter.buildCanvaMarkdownBundle(assessment, report);
    await navigator.clipboard.writeText(bundle);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRegenerateNarrative = async (targetMode: 'ai_hybrid' | 'deterministic') => {
    if (!onSavePhrasing) return;
    setDeliveryError(null);
    setDeliveryFeedback(null);
    setRegeneratingMode(targetMode);
    try {
      const notesBySkill: Partial<Record<SkillId, string>> = {};
      if (skills) {
        (Object.keys(skills) as SkillId[]).forEach((k) => {
          if (skills[k]?.verifiedNotes) notesBySkill[k] = skills[k]!.verifiedNotes;
        });
      }
      const nextPhrasing = await ApiClient.phraseLockedReport({
        clientName: assessment.clientName,
        gender: assessment.gender,
        coreData,
        phrasingMode: targetMode,
        skillInputs: {
          face: skills?.face?.structuredData as unknown as FaceReadingData | undefined,
          palm: skills?.palm?.structuredData as unknown as PalmReadingData | undefined,
          handwriting: skills?.handwriting?.structuredData as unknown as HandwritingData | undefined,
          astrology: skills?.astrology?.structuredData as unknown as AstrologyData | undefined,
          voice: skills?.voice?.structuredData as unknown as VoiceAcousticData | undefined,
          chakra: skills?.chakra?.structuredData as unknown as ChakraData | undefined,
          notesBySkill,
        },
      });
      await onSavePhrasing({ ...nextPhrasing, phrasingMode: targetMode });
      setDeliveryFeedback(
        targetMode === 'ai_hybrid'
          ? 'Generated personalized narrative anchored to the locked scores.'
          : 'Reverted report narrative to the standard rulebook template.'
      );
    } catch (err) {
      setDeliveryError(
        err instanceof Error ? err.message : 'Unable to regenerate report narrative.'
      );
    } finally {
      setRegeneratingMode(null);
    }
  };

  const handleSaveEditedNarrative = async () => {
    if (!onSavePhrasing || !draftPhrasing) return;
    setDeliveryError(null);
    setDeliveryFeedback(null);
    setSavingEdits(true);
    try {
      await onSavePhrasing({
        ...draftPhrasing,
        phrasingMode: 'edited',
        modelUsed: `${draftPhrasing.modelUsed.replace(/\s*\(Edited\)$/, '')} (Edited)`,
        phrasedAtIso: new Date().toISOString(),
      });
      setIsEditingNarrative(false);
      setDeliveryFeedback('Saved and approved your edited report narrative.');
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : 'Failed to save narrative edits.');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleSendEmail = async () => {
    setDeliveryError(null);
    setDeliveryFeedback(null);
    if (!emailInput.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
      setDeliveryError('Enter a valid client email address first.');
      return;
    }

    setSendingEmail(true);
    try {
      const htmlContent = ReportExporter.buildStandaloneHtml(assessment, report);
      const markdownContent = ReportExporter.buildMarkdownReport(assessment, report);
      const res = await ApiClient.sendReportEmail({
        toEmail: emailInput.trim(),
        clientName: assessment.clientName,
        clientCode: assessment.clientCode,
        htmlContent,
        markdownContent,
      });

      if (res.sent) {
        await onUpdateDeliveryStatus('emailed', emailInput.trim());
        setDeliveryFeedback(`Report delivered to ${emailInput.trim()} via SMTP.`);
      } else {
        setDeliveryFeedback(
          res.message ||
            'SMTP is not configured yet. Download the A4 HTML or Markdown (.md) report above to send to your client.'
        );
      }
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : 'Unable to send report email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleMarkCounselled = async () => {
    setDeliveryError(null);
    await onUpdateDeliveryStatus('counselled', emailInput.trim());
    setDeliveryFeedback('Dossier marked as Delivered & Counselled.');
  };

  const iacesBoxes = [
    {
      code: 'IS',
      key: 'iq' as const,
      name: 'Intellectual Strength',
      val: coreData.iaceq.iq,
      accent: '#1e3a5f',
      text: formatStrengthText(activePhrasing.iaceqExplanations.iq),
    },
    {
      code: 'AS',
      key: 'aq' as const,
      name: 'Adversity Strength',
      val: coreData.iaceq.aq,
      accent: '#b45309',
      text: formatStrengthText(activePhrasing.iaceqExplanations.aq),
    },
    {
      code: 'CS',
      key: 'cq' as const,
      name: 'Creative Strength',
      val: coreData.iaceq.cq,
      accent: '#0f766e',
      text: formatStrengthText(activePhrasing.iaceqExplanations.cq),
    },
    {
      code: 'ES',
      key: 'eq' as const,
      name: 'Emotional Strength',
      val: coreData.iaceq.eq,
      accent: '#475569',
      text: formatStrengthText(activePhrasing.iaceqExplanations.eq),
    },
  ];

  const preparedDate = new Date(report.coreData.calculatedAtIso || Date.now()).toLocaleDateString(
    'en-GB',
    { day: '2-digit', month: 'long', year: 'numeric' }
  );

  return (
    <div className="space-y-5">
      {/* Primary Action Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToWorkbench}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Workbench</span>
          </button>
          <div className="text-xs text-slate-500 font-mono truncate">
            {assessment.clientCode} · {phrasingModeLabel} · {report.integrityHash.slice(0, 12)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('full')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                viewMode === 'full' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Full Report</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('snapshot')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                viewMode === 'snapshot' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>1-Page Snapshot</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCanvaBundle()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied Markdown' : 'Copy for Canva'}</span>
          </button>
          <button
            type="button"
            onClick={() => ReportExporter.downloadMarkdownReport(assessment, report)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Download .md</span>
          </button>
          <button
            type="button"
            onClick={() => ReportExporter.downloadHtmlReport(assessment, report)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download A4 HTML</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white rounded-md hover:opacity-90 whitespace-nowrap"
            style={{ backgroundColor: branding.accentColor }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Narrative Mode & Edit Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Narrative Mode &amp; Client Delivery
            </h2>
            <p className="text-xs text-slate-500">
              Locked scores remain verified while you switch between personalized narrative prose, standard template text, or manual edits.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSavePhrasing && !isEditingNarrative && (
              <>
                <button
                  type="button"
                  disabled={regeneratingMode !== null}
                  onClick={() => void handleRegenerateNarrative('ai_hybrid')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-md hover:bg-[#0D625B] disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regeneratingMode === 'ai_hybrid' ? 'animate-spin' : ''}`} />
                  <span>
                    {regeneratingMode === 'ai_hybrid' ? 'Writing Narrative...' : 'Generate Narrative'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={regeneratingMode !== null}
                  onClick={() => void handleRegenerateNarrative('deterministic')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {regeneratingMode === 'deterministic' ? 'Reverting...' : 'Use Template'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPhrasing(report.phrasing);
                    setIsEditingNarrative(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit &amp; Approve</span>
                </button>
              </>
            )}

            {isEditingNarrative && (
              <>
                <button
                  type="button"
                  disabled={savingEdits}
                  onClick={() => void handleSaveEditedNarrative()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingEdits ? 'Saving...' : 'Save & Approve'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPhrasing(report.phrasing);
                    setIsEditingNarrative(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            Active phrasing: <strong className="text-slate-800">{phrasingModeLabel}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="client@example.com"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-52"
            />
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() => void handleSendEmail()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{sendingEmail ? 'Sending...' : 'Send via SMTP'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleMarkCounselled()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Counselled</span>
            </button>
          </div>
        </div>

        {deliveryError && (
          <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2">
            {deliveryError}
          </div>
        )}
        {deliveryFeedback && (
          <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded px-3 py-2">
            {deliveryFeedback}
          </div>
        )}
      </div>

      {/* Quick Email & WhatsApp Summary Share Strip */}
      {(() => {
        const shareSummaryText = [
          `Hello ${assessment.clientName},`,
          ``,
          `Your ${branding.practiceName} Assessment Summary (${assessment.clientCode}) is ready:`,
          `• Personality Combination: ${coreData.birdCombinationLabel} (Inner: ${coreData.innerBird} · Outer: ${coreData.outerBird})`,
          `• IACES Scores: IS ${coreData.iaceq.iq} | AS ${coreData.iaceq.aq} | CS ${coreData.iaceq.cq} | ES ${coreData.iaceq.eq}`,
          `• Brain Dominance: ${brain.dominantHemisphere} (${brain.leftBrainPct}% L / ${brain.rightBrainPct}% R)`,
          `• Primary Learning Style: ${vak.primaryModality} · ${learner.primaryPattern}`,
          coreData.careerDomains[0]
            ? `• Top Career Alignment: ${coreData.careerDomains.slice(0, 3).map((d) => d.domain).join(', ')}`
            : '',
          ``,
          `Warm regards,`,
          `${branding.practiceName}`,
        ]
          .filter((line) => line !== undefined)
          .join('\n');

        const cleanedPhone = (assessment.clientPhone || '').replace(/\D/g, '');
        const whatsappHref = `https://wa.me/${cleanedPhone}?text=${encodeURIComponent(shareSummaryText)}`;
        const mailtoHref = `mailto:${encodeURIComponent(emailInput || assessment.clientEmail || '')}?subject=${encodeURIComponent(`${branding.practiceName} Report Summary — ${assessment.clientName}`)}&body=${encodeURIComponent(shareSummaryText)}`;

        return (
          <div className="no-print bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <MessageSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>
                <strong>Quick Share Templates:</strong> Pre-filled client summary with Bird, IACES, Brain, VAK &amp; Career highlights.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareSummaryText);
                  setCopiedShareMsg(true);
                  setTimeout(() => setCopiedShareMsg(false), 2200);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                {copiedShareMsg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedShareMsg ? 'Copied!' : 'Copy Summary'}</span>
              </button>
              <a
                href={mailtoHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-white border border-slate-300 rounded-md hover:bg-sky-50"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Draft</span>
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp Summary</span>
              </a>
            </div>
          </div>
        );
      })()}

      {/* 1-PAGE EXECUTIVE SNAPSHOT VIEW */}
      {viewMode === 'snapshot' && (
        <article className="print-sheet mx-auto max-w-[210mm] bg-white border border-slate-200 rounded-lg overflow-hidden text-slate-900 p-8 space-y-6">
          <div
            className="flex items-start justify-between border-b-2 pb-4"
            style={{ borderColor: branding.accentColor }}
          >
            <div className="flex items-center gap-3">
              {branding.logoDataUrl && (
                <img
                  src={branding.logoDataUrl}
                  alt={branding.practiceName}
                  className="w-11 h-11 object-contain rounded"
                />
              )}
              <div>
                <div
                  className="text-xl font-bold tracking-tight"
                  style={{ color: branding.accentColor }}
                >
                  {branding.practiceName}
                </div>
                <div className="text-[11px] text-slate-500">
                  1-Page Executive Snapshot · {branding.tagline}
                </div>
              </div>
            </div>
            <div className="text-right text-xs text-slate-600 font-mono">
              <div className="font-semibold text-slate-900">{assessment.clientName}</div>
              <div>{assessment.clientCode}</div>
              <div>{assessment.birthDate} · {assessment.birthPlace}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 items-center">
            <div
              className="col-span-2 rounded-lg p-5 text-white space-y-2"
              style={{ backgroundColor: branding.accentColor }}
            >
              <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                Core Personality Archetype
              </div>
              <div className="text-2xl font-bold">{coreData.birdCombinationLabel}</div>
              <p className="text-xs text-slate-100 leading-relaxed">
                Inner Core: <strong>{coreData.innerBird}</strong> · Outer Expression:{' '}
                <strong>{coreData.outerBird}</strong> · Life Path{' '}
                <strong>#{coreData.numerology.lifePathNumber}</strong> ({coreData.astrologySummary.sunSign} Sun / {coreData.astrologySummary.moonSign} Moon)
              </p>
            </div>
            <div className="flex justify-center">
              <IacesRadarChart iaceq={coreData.iaceq} />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 text-center">
            {iacesBoxes.map((c) => (
              <div key={c.code} className="border border-slate-200 bg-slate-50 rounded-md p-3">
                <div className="text-[11px] font-semibold text-slate-500">{c.name}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-0.5" style={{ color: c.accent }}>
                  {c.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 border border-slate-200 rounded-md bg-white">
              <div className="font-semibold text-slate-900 mb-1">Brain Dominance</div>
              <div className="text-slate-700 font-medium">{brain.dominantHemisphere}</div>
              <div className="text-slate-500 tabular-nums mt-0.5">
                {brain.leftBrainPct}% Left · {brain.rightBrainPct}% Right
              </div>
            </div>
            <div className="p-3.5 border border-slate-200 rounded-md bg-white">
              <div className="font-semibold text-slate-900 mb-1">Learning Modality (VAK)</div>
              <div className="text-slate-700 font-medium">{vak.primaryModality} Primary</div>
              <div className="text-slate-500 tabular-nums mt-0.5">
                V {vak.visualPct}% · A {vak.auditoryPct}% · K {vak.kinestheticPct}%
              </div>
            </div>
            <div className="p-3.5 border border-slate-200 rounded-md bg-white">
              <div className="font-semibold text-slate-900 mb-1">Learner Pattern</div>
              <div className="text-slate-700 font-medium">{learner.primaryPattern}</div>
              <div className="text-slate-500 mt-0.5">Supported by {learner.secondaryPattern}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-4 border border-slate-200 rounded-md">
              <div className="font-semibold text-slate-900 mb-2">Top Career Alignments</div>
              <ul className="space-y-1.5">
                {coreData.careerDomains.slice(0, 4).map((d) => (
                  <li key={d.domain} className="flex items-center justify-between gap-2">
                    <span className="text-slate-800">{d.domain}</span>
                    <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                      {d.alignmentScore}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="p-4 border border-slate-200 rounded-md">
              <div className="font-semibold text-slate-900 mb-2">Leadership &amp; Key Summary</div>
              <p className="text-slate-600 leading-relaxed line-clamp-5">
                {activePhrasing.leadershipSummary}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
            <span>{branding.footerText}</span>
            <span className="font-mono">Prepared {preparedDate} · Hash {report.integrityHash.slice(0, 10)}</span>
          </div>
        </article>
      )}

      {/* EXECUTIVE A4 REPORT SHEET */}
      <article className={`print-sheet mx-auto max-w-[210mm] bg-white border border-slate-200 rounded-lg overflow-hidden text-slate-900 ${viewMode === 'snapshot' ? 'hidden' : ''}`}>
        {/* === PAGE 1: EXECUTIVE COVER PAGE === */}
        <section
          className="relative text-white p-8 sm:p-12 min-h-[260mm] flex flex-col justify-between"
          style={{
            background: `linear-gradient(180deg, ${branding.accentColor} 0%, #152b47 65%, #0f1f36 100%)`,
          }}
        >
          {/* Top Brand Strip */}
          <div className="flex items-start justify-between border-b border-white/15 pb-6">
            <div>
              <div className="text-xs uppercase tracking-[0.22em] text-amber-300 font-semibold">
                {branding.footerText}
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight mt-1.5">
                {branding.practiceName}
              </div>
              <div className="text-sm text-slate-200 mt-1">
                {branding.tagline}
              </div>
            </div>
            <div className="w-14 h-14 rounded-xl border border-amber-300/40 bg-white/10 flex items-center justify-center shrink-0 overflow-hidden p-1">
              {branding.logoDataUrl ? (
                <img
                  src={branding.logoDataUrl}
                  alt={branding.practiceName}
                  className="w-full h-full object-contain rounded"
                />
              ) : (
                <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
                  <circle cx="20" cy="20" r="16" fill="none" stroke="#fcd34d" strokeWidth="1.8" />
                  <path d="M20 7 L31 20 L20 33 L9 20 Z" fill="rgba(252,211,77,0.18)" stroke="#fcd34d" strokeWidth="1.4" />
                  <circle cx="20" cy="20" r="3.5" fill="#fcd34d" />
                </svg>
              )}
            </div>
          </div>

          {/* Centerpiece Client & Bird Identity */}
          <div className="my-10 space-y-8">
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-[0.2em] text-teal-200 font-semibold">
                Confidential Client Profile
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
                {assessment.clientName}
              </h1>
              <p className="text-sm text-slate-200 font-mono">
                {assessment.birthDate} · {assessment.birthTime} · {assessment.birthPlace}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white/10 border border-white/15 rounded-xl p-6">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                  Inner Core Temperament
                </div>
                <div className="text-3xl font-bold mt-1">{coreData.innerBird}</div>
                <div className="text-xs text-slate-200 mt-1">
                  Innate decision instinct &amp; emotional anchor
                </div>
              </div>
              <div className="sm:border-l sm:border-white/15 sm:pl-6">
                <div className="text-[11px] uppercase tracking-wider text-teal-200 font-semibold">
                  Outer Expression Style
                </div>
                <div className="text-3xl font-bold mt-1">{coreData.outerBird}</div>
                <div className="text-xs text-slate-200 mt-1">
                  Visible communication, leadership &amp; presence
                </div>
              </div>
            </div>

            {/* Executive KPI Snapshot Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg bg-white/5 border border-white/15 p-3.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-300">IACES Index</div>
                <div className="text-base font-bold font-mono tabular-nums mt-1">
                  {coreData.iaceq.iq}/{coreData.iaceq.aq}/{coreData.iaceq.cq}/{coreData.iaceq.eq}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">IS · AS · CS · ES</div>
              </div>
              <div className="rounded-lg bg-white/5 border border-white/15 p-3.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-300">Brain Split</div>
                <div className="text-base font-bold font-mono tabular-nums mt-1">
                  L {brain.leftBrainPct}% · R {brain.rightBrainPct}%
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">{brain.dominantHemisphere}</div>
              </div>
              <div className="rounded-lg bg-white/5 border border-white/15 p-3.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-300">VAK Primary</div>
                <div className="text-base font-bold mt-1">{vak.primaryModality}</div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  V{vak.visualPct} · A{vak.auditoryPct} · K{vak.kinestheticPct}
                </div>
              </div>
              <div className="rounded-lg bg-white/5 border border-white/15 p-3.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-300">Learner Type</div>
                <div className="text-base font-bold mt-1">
                  {learner.primaryPattern.replace(' Learner', '')}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  Birth {coreData.numerology.birthNumber} / LP {coreData.numerology.lifePathNumber}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Metadata & Verification */}
          <div className="pt-6 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-200">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Dossier Reference</div>
              <div className="font-mono font-semibold text-white mt-0.5">{assessment.clientCode}</div>
              <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                Hash: {report.integrityHash.slice(0, 14)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Prepared &amp; Verified</div>
              <div className="font-semibold text-white mt-0.5">{preparedDate}</div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                {report.lockedByName || 'Practice Counsellor'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Advisory Basis</div>
              <div className="font-semibold text-white mt-0.5">6-Modality Synthesis</div>
              <div className="text-[10px] text-slate-300 mt-0.5">{phrasingModeLabel}</div>
            </div>
          </div>
        </section>

        {/* === BODY PAGES === */}
        <div className="print-page-break p-7 sm:p-10 space-y-6">
          {/* Running Body Header */}
          <header className="border-b-2 border-[#1e3a5f] pb-3 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <div className="text-[18px] font-bold text-[#1e3a5f] tracking-tight">
                {assessment.clientName} — {coreData.birdCombinationLabel}
              </div>
              <div className="text-xs text-slate-600">
                Sun {coreData.astrologySummary.sunSign} · Moon {coreData.astrologySummary.moonSign} · Ascendant {coreData.astrologySummary.ascendantSign} ({coreData.astrologySummary.nakshatra})
              </div>
            </div>
            <div className="text-[11px] text-slate-500 font-mono sm:text-right">
              <div>{assessment.clientCode}</div>
              <div>{phrasingModeLabel}</div>
            </div>
          </header>

          {/* 01. Personality Type */}
          <section className="print-break-inside-avoid space-y-2.5">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              01. Personality Type (Four-Bird Framework)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-[11px] font-semibold text-slate-600">Primary (Inner Personality)</div>
                <div className="text-[22px] font-bold text-[#1e3a5f] mt-0.5">{coreData.innerBird}</div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-[11px] font-semibold text-slate-600">Secondary (Outer Personality)</div>
                <div className="text-[22px] font-bold text-teal-800 mt-0.5">{coreData.outerBird}</div>
              </div>
            </div>
          </section>

          {/* 02. Core Personality Traits */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              02. Core Personality Traits ({coreData.personalityTraits.length})
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 list-disc pl-5 text-[13px] text-slate-800">
              {coreData.personalityTraits.map((trait) => (
                <li key={trait}>{trait}</li>
              ))}
            </ul>
          </section>

          {/* 03. Leadership Style Distribution */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              03. Leadership Style Distribution
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-6 p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <LeadershipBarChart leadership={coreData.leadership} />
              </div>
              <div className="md:col-span-6">
                {isEditingNarrative && draftPhrasing ? (
                  <textarea
                    rows={5}
                    value={draftPhrasing.leadershipSummary}
                    onChange={(e) =>
                      setDraftPhrasing({ ...draftPhrasing, leadershipSummary: e.target.value })
                    }
                    className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
                  />
                ) : (
                  <p className="text-[13px] text-slate-800 leading-relaxed">
                    {activePhrasing.leadershipSummary}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 04. Brain Dominance Profile */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              04. Left &amp; Right Brain Dominance Profile — Left {brain.leftBrainPct}% · Right {brain.rightBrainPct}% ({brain.dominantHemisphere})
            </h2>
            <BrainQuadrantsChart brain={brain} />
            {brain.skillContributions && brain.skillContributions.length > 0 && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-200 py-1.5 px-2 font-semibold">Verified Client Skill</th>
                    <th className="border border-slate-200 py-1.5 px-2 font-semibold">Observed Client Input</th>
                    <th className="border border-slate-200 py-1.5 px-2 font-semibold text-right">Left Brain</th>
                    <th className="border border-slate-200 py-1.5 px-2 font-semibold text-right">Right Brain</th>
                  </tr>
                </thead>
                <tbody>
                  {brain.skillContributions.map((row) => (
                    <tr key={row.skill}>
                      <td className="border border-slate-200 py-1.5 px-2 font-semibold text-slate-900">{row.skill}</td>
                      <td className="border border-slate-200 py-1.5 px-2 text-slate-700">{row.observedCue}</td>
                      <td className="border border-slate-200 py-1.5 px-2 text-right font-mono font-semibold text-[#1e3a5f] tabular-nums">
                        {row.leftPct}%
                      </td>
                      <td className="border border-slate-200 py-1.5 px-2 text-right font-mono font-semibold text-teal-800 tabular-nums">
                        {row.rightPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={4}
                value={draftPhrasing.brainDominanceSummary || brainSummary}
                onChange={(e) =>
                  setDraftPhrasing({ ...draftPhrasing, brainDominanceSummary: e.target.value })
                }
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800 leading-relaxed">{brainSummary}</p>
            )}
          </section>

          {/* 05. IACES Strength Profile with Radar Chart */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              05. IACES Strength Profile (IS · AS · CS · ES)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-5 p-3 bg-slate-50 border border-slate-200 rounded-md">
                <IacesRadarChart iaceq={coreData.iaceq} />
              </div>
              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {iacesBoxes.map((s) => (
                  <div
                    key={s.code}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-md"
                    style={{ borderTopWidth: '3px', borderTopColor: s.accent }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-800">
                        {s.code} · {s.name}
                      </span>
                      <span className="text-sm font-bold font-mono tabular-nums" style={{ color: s.accent }}>
                        {s.val}
                      </span>
                    </div>
                    {isEditingNarrative && draftPhrasing ? (
                      <textarea
                        rows={4}
                        value={draftPhrasing.iaceqExplanations[s.key]}
                        onChange={(e) =>
                          setDraftPhrasing({
                            ...draftPhrasing,
                            iaceqExplanations: {
                              ...draftPhrasing.iaceqExplanations,
                              [s.key]: e.target.value,
                            },
                          })
                        }
                        className="w-full mt-1.5 p-1.5 text-[12px] border border-[#1E3A5F]/40 rounded bg-white"
                      />
                    ) : (
                      <p className="text-[12px] text-slate-700 leading-relaxed mt-1.5">{s.text}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 06. VAK Learning Style */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              06. VAK Learning Style — Simultaneous Visual, Auditory &amp; Kinesthetic
            </h2>
            <VakTriBarChart vak={vak} />
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={3}
                value={draftPhrasing.vakSummary || vakSummary}
                onChange={(e) => setDraftPhrasing({ ...draftPhrasing, vakSummary: e.target.value })}
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800 leading-relaxed">{vakSummary}</p>
            )}
          </section>

          {/* 07. Learner Pattern Profile */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              07. Learner Pattern Profile ({learner.primaryPattern})
            </h2>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
              <LearnerPatternChart learner={learner} />
            </div>
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={3}
                value={draftPhrasing.learnerPatternSummary || learnerSummary}
                onChange={(e) =>
                  setDraftPhrasing({ ...draftPhrasing, learnerPatternSummary: e.target.value })
                }
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800 leading-relaxed">{learnerSummary}</p>
            )}
          </section>

          {/* 08. Dasha Awareness */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              08. Dasha Awareness (0–80 Years Timeline)
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Planetary Period</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Age Window</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Calendar Years</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Core Theme &amp; Guidance</th>
                </tr>
              </thead>
              <tbody>
                {coreData.dashaTimeline.map((d) => (
                  <tr key={`${d.planet}-${d.startAge}`}>
                    <td className="border border-slate-200 py-1.5 px-2 font-semibold text-slate-900">{d.planet}</td>
                    <td className="border border-slate-200 py-1.5 px-2 tabular-nums">
                      {d.startAge}–{d.endAge} yrs
                    </td>
                    <td className="border border-slate-200 py-1.5 px-2 tabular-nums">
                      {d.startYear}–{d.endYear}
                    </td>
                    <td className="border border-slate-200 py-1.5 px-2 text-slate-800">
                      {d.theme} — {d.focusGuidance}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* 09. Numerology Profile */}
          <section className="print-break-inside-avoid space-y-2.5">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              09. Numerology Profile
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-[11px] font-semibold text-slate-600">Birth Number / Life Path Number</div>
                <div className="text-[20px] font-bold text-slate-900 mt-0.5 tabular-nums">
                  {coreData.numerology.birthNumber} / {coreData.numerology.lifePathNumber}
                </div>
                <p className="text-[13px] text-slate-700 mt-1">{coreData.numerology.coreArchetype}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-[11px] font-semibold text-slate-600">Lucky Attributes</div>
                <p className="text-[13px] text-slate-800 mt-1.5 leading-relaxed">
                  Numbers: {coreData.numerology.luckyNumbers.join(', ')} · Letters: {coreData.numerology.luckyAlphabets.join(', ')} · Colors: {coreData.numerology.luckyColors.join(', ')} · Days: {coreData.numerology.luckyDays.join(', ')}
                </p>
              </div>
            </div>
            <p className="text-[13px] text-slate-800">
              <strong>Strengths:</strong> {coreData.numerology.strengths.join('; ')}
            </p>
            <p className="text-[13px] text-slate-800">
              <strong>Challenges:</strong> {coreData.numerology.challenges.join('; ')}
            </p>
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={4}
                value={draftPhrasing.numerologyBehavior}
                onChange={(e) =>
                  setDraftPhrasing({ ...draftPhrasing, numerologyBehavior: e.target.value })
                }
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800 leading-relaxed">
                {activePhrasing.numerologyBehavior}
              </p>
            )}
          </section>

          {/* 10. Top 5 Hobby & Enrichment Skills */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              10. Top 5 Hobby &amp; Enrichment Skills
            </h2>
            <ul className="list-disc pl-5 space-y-1 text-[13px] text-slate-800">
              {coreData.hobbySkills.map((hobby) => (
                <li key={hobby}>{hobby}</li>
              ))}
            </ul>
          </section>

          {/* 11. Subjective Skills & Career Domains (Top 10) */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              11. Subjective Skills &amp; Career Domains (Top 10)
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold w-9">#</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Career Domain</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Alignment</th>
                  <th className="border border-slate-200 py-1.5 px-2 font-semibold">Advisory Rationale</th>
                </tr>
              </thead>
              <tbody>
                {coreData.careerDomains.map((c, idx) => (
                  <tr key={c.domain}>
                    <td className="border border-slate-200 py-1.5 px-2 tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-200 py-1.5 px-2 font-semibold text-slate-900">{c.domain}</td>
                    <td className="border border-slate-200 py-1.5 px-2 tabular-nums font-mono">{c.alignmentScore}%</td>
                    <td className="border border-slate-200 py-1.5 px-2 text-slate-800">
                      {isEditingNarrative && draftPhrasing ? (
                        <input
                          type="text"
                          value={draftPhrasing.careerRationales[idx]?.rationale || c.skillBasis}
                          onChange={(e) => {
                            const nextCareers = draftPhrasing.careerRationales.map((item, i) =>
                              i === idx ? { ...item, rationale: e.target.value } : item
                            );
                            setDraftPhrasing({ ...draftPhrasing, careerRationales: nextCareers });
                          }}
                          className="w-full px-1.5 py-0.5 text-xs border border-[#1E3A5F]/40 rounded bg-white"
                        />
                      ) : (
                        activePhrasing.careerRationales[idx]?.rationale || c.skillBasis
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* 12. Handwriting Analysis */}
          <section className="print-break-inside-avoid space-y-2">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              12. Handwriting Analysis
            </h2>
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={4}
                value={draftPhrasing.handwritingParagraph}
                onChange={(e) =>
                  setDraftPhrasing({ ...draftPhrasing, handwritingParagraph: e.target.value })
                }
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800 leading-relaxed">
                {activePhrasing.handwritingParagraph}
              </p>
            )}
          </section>

          {/* 13. Chakra Analysis */}
          <section className="print-break-inside-avoid space-y-3">
            <h2 className="text-[15px] font-bold text-[#1e3a5f] border-b border-slate-200 pb-1">
              13. Chakra Analysis
            </h2>
            {coreData.chakraProvided && coreData.chakraCenters ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <ChakraEnergyChart centers={coreData.chakraCenters} />
              </div>
            ) : null}
            {isEditingNarrative && draftPhrasing ? (
              <textarea
                rows={3}
                value={draftPhrasing.chakraNarrative}
                onChange={(e) =>
                  setDraftPhrasing({ ...draftPhrasing, chakraNarrative: e.target.value })
                }
                className="w-full p-2.5 text-[13px] border border-[#1E3A5F]/40 rounded-md bg-white"
              />
            ) : (
              <p className="text-[13px] text-slate-800">{activePhrasing.chakraNarrative}</p>
            )}
          </section>

          {/* Executive Footer */}
          <footer className="mt-6 pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:justify-between gap-2 text-[11px] text-slate-500">
            <span>EKASA Global Practice System · Core {coreData.engineVersion} · {phrasingModeLabel}</span>
            <span>Confirmed by {report.lockedByName || 'Practice Counsellor'}</span>
          </footer>
        </div>
      </article>
    </div>
  );
}

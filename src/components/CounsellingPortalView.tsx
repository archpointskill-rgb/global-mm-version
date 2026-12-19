import { useEffect, useState } from 'react';
import {
  Video,
  Calendar,
  Mail,
  CheckCircle2,
  FileText,
  Save,
  ExternalLink,
  AlertCircle,
  Search,
  RefreshCw,
  Compass,
  ClipboardPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  ClientAssessment,
  CounsellingActionItem,
  LockedReportDocument,
  TeamMember,
} from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { GoogleWorkspaceService } from '../services/GoogleWorkspaceService';
import { ReportExporter } from '../services/ReportExporter';
import { ApiClient } from '../services/ApiClient';
import { getCachedWorkspaceAccessToken } from '../services/firebase';
import { buildCounsellingSessionPlan } from '../utils/ekasaReportHelpers';

interface CounsellingPortalViewProps {
  assessments: ClientAssessment[];
  currentUser: TeamMember;
  canExportOrEmail?: boolean;
  onRefreshAssessments: () => Promise<void>;
  onReconnectWorkspace: () => Promise<void>;
  onOpenFullA4Report: (assessment: ClientAssessment) => void;
}

type PendingConfirmationAction =
  | { type: 'schedule_meet' }
  | { type: 'send_report_email' };

export function CounsellingPortalView({
  assessments,
  currentUser,
  canExportOrEmail = true,
  onRefreshAssessments,
  onReconnectWorkspace,
  onOpenFullA4Report,
}: CounsellingPortalViewProps) {
  // Counselling portal only exposes clients whose report has been generated (finalized or core_locked)
  const readyClients = assessments.filter(
    (a) => a.stage === 'finalized' || a.stage === 'core_locked'
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(readyClients[0]?.id || null);
  const selected = readyClients.find((c) => c.id === selectedId) || readyClients[0] || null;

  const [loadedReport, setLoadedReport] = useState<LockedReportDocument | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // Google Meet scheduler state
  const [meetTitle, setMeetTitle] = useState('');
  const [meetDate, setMeetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [meetTime, setMeetTime] = useState('16:00');
  const [meetDurationMins, setMeetDurationMins] = useState(45);

  // Notes & Warm Email state
  const [reportNotes, setReportNotes] = useState('');
  const [counsellingNotes, setCounsellingNotes] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [warmMessage, setWarmMessage] = useState('');
  const [actionItems, setActionItems] = useState<CounsellingActionItem[]>([]);
  const [newActionText, setNewActionText] = useState('');
  const [newActionDue, setNewActionDue] = useState('');

  const [confirmAction, setConfirmAction] = useState<PendingConfirmationAction | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasWorkspaceToken = Boolean(getCachedWorkspaceAccessToken());

  useEffect(() => {
    if (!selected) {
      setLoadedReport(null);
      return;
    }

    setMeetTitle(`EKASA Global Counselling — ${selected.clientName} (${selected.clientCode})`);
    setReportNotes(selected.reportNotes || '');
    setCounsellingNotes(selected.counsellingNotes || '');
    setActionItems(selected.actionPlan || []);
    setNewActionText('');
    setNewActionDue('');
    setRecipientEmail(selected.clientEmail || '');
    setWarmMessage(
      `Dear ${selected.clientName},\n\nWarm greetings from Arch Point Wellness Pvt. Ltd. (EKASA)! Thank you for joining us for your personalized EKASA Global counselling session.\n\nPlease find your finalized EKASA Global Personality & Advisory Report attached to this email. Whenever you wish to revisit any career, Dasha, or personal wellness insights, feel free to reach out to us.\n\nWarm regards,\n${currentUser.displayName}\nTeam Arch Point Wellness Pvt. Ltd. (EKASA)`
    );

    setLoadingReport(true);
    AssessmentRepository.getLockedReport(selected.id)
      .then(setLoadedReport)
      .catch(() => setLoadedReport(null))
      .finally(() => setLoadingReport(false));
  }, [selected?.id, currentUser.displayName]);

  const filteredClients = readyClients.filter((c) => {
    const term = searchTerm.trim().toLowerCase();
    return (
      !term ||
      c.clientName.toLowerCase().includes(term) ||
      c.clientCode.toLowerCase().includes(term)
    );
  });

  const handleSaveNotes = async () => {
    if (!selected) return;
    setError(null);
    setFeedback(null);
    setBusyAction('save_notes');
    try {
      await AssessmentRepository.saveCounsellingSessionAndNotes(
        selected.id,
        {
          reportNotes,
          counsellingNotes,
        },
        currentUser,
        `Saved report & counselling notes for ${selected.clientCode}`
      );
      await onRefreshAssessments();
      setFeedback('Report notes and counselling notes saved to client dossier.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save counselling notes.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkCounsellingDone = async () => {
    if (!selected) return;
    setError(null);
    setFeedback(null);
    setBusyAction('mark_done');
    try {
      const updatedSession = selected.counsellingSession
        ? { ...selected.counsellingSession, status: 'completed' as const }
        : undefined;
      await AssessmentRepository.saveCounsellingSessionAndNotes(
        selected.id,
        {
          deliveryStatus: 'counselled',
          counsellingCompletedAt: new Date().toISOString(),
          counsellingNotes,
          reportNotes,
          ...(updatedSession ? { counsellingSession: updatedSession } : {}),
        },
        currentUser,
        `Marked counselling session completed for ${selected.clientCode}`
      );
      await onRefreshAssessments();
      setFeedback(`Counselling marked complete for ${selected.clientName}. You may now email the report below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark counselling done.');
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedMeetSchedule = async () => {
    if (!selected) return;
    setConfirmAction(null);
    setError(null);
    setFeedback(null);
    setBusyAction('meet');
    try {
      const startDt = new Date(`${meetDate}T${meetTime}:00`);
      const endDt = new Date(startDt.getTime() + meetDurationMins * 60_000);
      const result = await GoogleWorkspaceService.scheduleCounsellingMeetSession({
        clientName: selected.clientName,
        clientCode: selected.clientCode,
        clientEmail: recipientEmail.trim() || selected.clientEmail,
        title: meetTitle.trim(),
        startIso: startDt.toISOString(),
        endIso: endDt.toISOString(),
        notes: counsellingNotes,
      });

      await AssessmentRepository.saveCounsellingSessionAndNotes(
        selected.id,
        {
          counsellingSession: {
            title: meetTitle.trim(),
            scheduledStartIso: startDt.toISOString(),
            scheduledEndIso: endDt.toISOString(),
            meetLink: result.meetLink,
            calendarEventId: result.calendarEventId,
            scheduledByUid: currentUser.uid,
            scheduledByName: currentUser.displayName,
            status: 'scheduled',
          },
        },
        currentUser,
        `Scheduled Google Meet (${meetDate} ${meetTime}) for ${selected.clientCode}`
      );
      await onRefreshAssessments();
      setFeedback(`Google Meet session scheduled and linked to ${selected.clientName}'s calendar.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Google Meet session.');
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedEmailShare = async () => {
    if (!selected || !loadedReport) return;
    setConfirmAction(null);
    setError(null);
    setFeedback(null);

    const toEmail = recipientEmail.trim();
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      setError('Enter a valid client email address before sending.');
      return;
    }

    setBusyAction('email');
    try {
      const htmlReport = ReportExporter.buildStandaloneHtml(selected, loadedReport);
      const markdownReport = ReportExporter.buildMarkdownReport(selected, loadedReport);
      let deliveredVia = '';

      if (getCachedWorkspaceAccessToken()) {
        await GoogleWorkspaceService.sendGmailReport({
          toEmail,
          subject: `Your Finalized EKASA Global Report — ${selected.clientName} (${selected.clientCode})`,
          warmMessage,
          htmlReport,
          fileName: `EKASA_Global_${selected.clientName.replace(/[^a-zA-Z0-9]+/g, '_')}_Report.html`,
        });
        deliveredVia = 'Gmail';
      } else {
        const res = await ApiClient.sendReportEmail({
          toEmail,
          clientName: selected.clientName,
          clientCode: selected.clientCode,
          htmlContent: htmlReport,
          markdownContent: markdownReport,
          warmMessage,
        });
        if (!res.sent) {
          throw new Error(
            res.message ||
              'Connect Google Workspace (Gmail) above or configure SMTP secrets to send emails directly from the portal.'
          );
        }
        deliveredVia = 'Company SMTP';
      }

      await AssessmentRepository.saveCounsellingSessionAndNotes(
        selected.id,
        {
          deliveryStatus: 'emailed',
          clientEmail: toEmail,
        },
        currentUser,
        `Shared finalized EKASA Global Report to ${toEmail} via ${deliveredVia}`
      );
      await onRefreshAssessments();
      setFeedback(`Finalized EKASA Global Report delivered to ${toEmail} via ${deliveredVia}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to email finalized report.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Counselling Portal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Focused view of verified Client Information and Finalized EKASA Global Reports, Google Meet scheduling, notes, and direct report sharing.
          </p>
        </div>

        {!hasWorkspaceToken && (
          <button
            type="button"
            onClick={() => void onReconnectWorkspace()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1E3A5F] bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Connect Google Meet &amp; Gmail</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          {error.toLowerCase().includes('google') && (
            <button
              type="button"
              onClick={() => void onReconnectWorkspace()}
              className="px-2.5 py-1 bg-white border border-red-300 rounded text-red-800 font-medium shrink-0"
            >
              Reconnect Google
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-md bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {readyClients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No Finalized EKASA Global Reports Ready for Counselling Yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Once IT completes processing and generates a client&apos;s EKASA Global Report, their dossier automatically appears here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Client Ready List (Strictly Client Info + Report Ready) */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg">
            <div className="p-3.5 border-b border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search client or Client ID..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 max-h-[620px] overflow-y-auto">
              {filteredClients.map((client) => {
                const isSelected = client.id === selected?.id;
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(client.id);
                      setFeedback(null);
                      setError(null);
                    }}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {client.clientName}
                      </span>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${
                          client.deliveryStatus === 'emailed'
                            ? 'text-emerald-700'
                            : client.deliveryStatus === 'counselled'
                              ? 'text-[#1E3A5F]'
                              : 'text-amber-700'
                        }`}
                      >
                        {client.deliveryStatus === 'emailed'
                          ? 'Report Emailed'
                          : client.deliveryStatus === 'counselled'
                            ? 'Counselled'
                            : 'Ready'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {client.clientCode}
                    </div>
                    {client.counsellingSession?.meetLink && (
                      <div className="text-[11px] text-teal-700 mt-1">
                        Meet scheduled: {new Date(client.counsellingSession.scheduledStartIso).toLocaleString()}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Client Information + Finalized Report + Meet + Notes + Delivery */}
          {selected && (
            <div className="lg:col-span-8 space-y-5">
              {/* 1. Client Information & Finalized Report Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      Client ID: {selected.clientCode}
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                      {selected.clientName}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      DOB: {selected.birthDate} · TOB: {selected.birthTime} · POB: {selected.birthPlace}
                      {selected.clientPhone ? ` · Phone: ${selected.clientPhone}` : ''}
                    </p>
                  </div>

                  {loadedReport && canExportOrEmail && (
                    <button
                      type="button"
                      onClick={() => onOpenFullA4Report(selected)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Open Full EKASA Report (A4 / PDF)</span>
                    </button>
                  )}
                </div>

                {loadingReport ? (
                  <div className="py-6 text-xs text-slate-500">Loading finalized report summary...</div>
                ) : loadedReport ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-slate-500">Personality Synthesis</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {loadedReport.coreData.birdCombinationLabel}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-slate-500">IACES Strengths</div>
                      <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                        IS {loadedReport.coreData.iaceq.iq} · AS {loadedReport.coreData.iaceq.aq} · CS {loadedReport.coreData.iaceq.cq} · ES {loadedReport.coreData.iaceq.eq}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-slate-500">Top Career Match</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                        {loadedReport.coreData.careerDomains[0]?.domain || 'Advisory'}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                      <div className="text-slate-500">Delivery Status</div>
                      <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                        {(selected.deliveryStatus || 'not_sent').toUpperCase()}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-amber-700">
                    Locked report document is loading or awaiting final sync.
                  </div>
                )}
              </div>

              {/* 2. Online Counselling via Google Meet */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4 text-[#1E3A5F]" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Google Calendar &amp; Google Meet Counselling Session
                    </h3>
                  </div>

                  {selected.counsellingSession?.meetLink && (
                    <a
                      href={selected.counsellingSession.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <span>Join Google Meet</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {selected.counsellingSession?.meetLink && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <strong>Scheduled:</strong>{' '}
                      {new Date(selected.counsellingSession.scheduledStartIso).toLocaleString()} ·{' '}
                      <span className="font-mono">{selected.counsellingSession.meetLink}</span>
                    </div>
                    <span className="font-medium">
                      Host: {selected.counsellingSession.scheduledByName}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Session Title
                    </label>
                    <input
                      type="text"
                      value={meetTitle}
                      onChange={(e) => setMeetTitle(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={meetDate}
                      onChange={(e) => setMeetDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Time</label>
                      <input
                        type="time"
                        value={meetTime}
                        onChange={(e) => setMeetTime(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Mins</label>
                      <select
                        value={meetDurationMins}
                        onChange={(e) => setMeetDurationMins(Number(e.target.value))}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value={30}>30m</option>
                        <option value={45}>45m</option>
                        <option value={60}>60m</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={busyAction === 'meet'}
                    onClick={() => setConfirmAction({ type: 'schedule_meet' })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'meet'
                        ? 'Scheduling...'
                        : 'Schedule Google Meet Counselling'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction === 'mark_done'}
                    onClick={() => void handleMarkCounsellingDone()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'mark_done' ? 'Saving...' : 'Mark Counselling Done'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 2.5 Structured Session Talking Points & 30-60-90 Day Action Plan */}
              {loadedReport && (() => {
                const sessionPlan = buildCounsellingSessionPlan(selected, loadedReport.coreData);
                return (
                  <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <Compass className="w-4 h-4 text-[#1E3A5F]" />
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Structured Session Talking Points &amp; 30-60-90 Day Action Plan
                          </h3>
                          <p className="text-xs text-slate-500">
                            Tailored from {selected.clientName}&apos;s locked profile, active Dasha window, VAK &amp; Learner Pattern, and IACES Strength balance.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCounsellingNotes((prev) =>
                            prev.trim()
                              ? `${prev.trim()}\n\n${sessionPlan.formattedNotesText}`
                              : sessionPlan.formattedNotesText
                          );
                          setFeedback('Structured talking points & 30-60-90 day action plan inserted into Counselling Notes below.');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
                      >
                        <ClipboardPlus className="w-3.5 h-3.5" />
                        <span>Insert into Counselling Notes</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="font-semibold text-[#1E3A5F]">Active Planetary Dasha Window</div>
                        {sessionPlan.currentDasha ? (
                          <div className="mt-1 text-slate-700">
                            <span className="font-semibold text-slate-900">
                              {sessionPlan.currentDasha.planet} ({sessionPlan.currentDasha.startYear}–{sessionPlan.currentDasha.endYear})
                            </span>{' '}
                            — {sessionPlan.currentDasha.theme}. {sessionPlan.currentDasha.focusGuidance}
                          </div>
                        ) : (
                          <div className="mt-1 text-slate-500">Dasha details available in Section 08.</div>
                        )}
                      </div>

                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="font-semibold text-[#1E3A5F]">
                          Primary Strength Coaching Lever: {sessionPlan.growthFocus.lowestStrengthLabel} ({sessionPlan.growthFocus.lowestStrengthScore}/100)
                        </div>
                        <div className="mt-1 text-slate-700">
                          {sessionPlan.growthFocus.coachingAngle}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-800">
                        Recommended Session Opener &amp; Discovery Questions
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                        {sessionPlan.openingQuestions.map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {sessionPlan.actionPlan.map((phase) => (
                        <div key={phase.horizon} className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                          <div className="text-[11px] font-mono font-semibold text-teal-700">
                            {phase.horizon}
                          </div>
                          <div className="text-xs font-semibold text-slate-900">{phase.title}</div>
                          <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-700">
                            {phase.steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 3. Report Notes & Counselling Notes */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Report Notes &amp; Live Counselling Session Notes
                  </h3>
                  <button
                    type="button"
                    disabled={busyAction === 'save_notes'}
                    onClick={() => void handleSaveNotes()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{busyAction === 'save_notes' ? 'Saving...' : 'Save Notes'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Report Notes (Key Highlights &amp; Context)
                    </label>
                    <textarea
                      rows={4}
                      value={reportNotes}
                      onChange={(e) => setReportNotes(e.target.value)}
                      placeholder="Key diagnostic nuances or report emphasis points..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Counselling Notes (Client Questions &amp; Action Plan)
                    </label>
                    <textarea
                      rows={4}
                      value={counsellingNotes}
                      onChange={(e) => setCounsellingNotes(e.target.value)}
                      placeholder="Record career commitments, guidance milestones, and follow-up plan..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Follow-Up Action Plan Checklist */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-800">
                      Follow-Up Action Plan Checklist ({actionItems.filter((i) => i.completed).length}/{actionItems.length} completed)
                    </h4>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newActionText}
                      onChange={(e) => setNewActionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newActionText.trim()) {
                          e.preventDefault();
                          const next: CounsellingActionItem[] = [
                            ...actionItems,
                            {
                              id: `act_${Date.now()}`,
                              title: newActionText.trim(),
                              dueDate: newActionDue || undefined,
                              completed: false,
                            },
                          ];
                          setActionItems(next);
                          setNewActionText('');
                          setNewActionDue('');
                          void AssessmentRepository.updateAssessmentMeta(
                            selected.id,
                            { actionPlan: next },
                            currentUser
                          ).then(onRefreshAssessments);
                        }
                      }}
                      placeholder="Add client action step (e.g. Complete career journaling exercise)..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <input
                      type="date"
                      value={newActionDue}
                      onChange={(e) => setNewActionDue(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      disabled={!newActionText.trim()}
                      onClick={() => {
                        if (!newActionText.trim()) return;
                        const next: CounsellingActionItem[] = [
                          ...actionItems,
                          {
                            id: `act_${Date.now()}`,
                            title: newActionText.trim(),
                            dueDate: newActionDue || undefined,
                            completed: false,
                          },
                        ];
                        setActionItems(next);
                        setNewActionText('');
                        setNewActionDue('');
                        void AssessmentRepository.updateAssessmentMeta(
                          selected.id,
                          { actionPlan: next },
                          currentUser
                        ).then(onRefreshAssessments);
                      }}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-40 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Step</span>
                    </button>
                  </div>

                  {actionItems.length > 0 && (
                    <ul className="space-y-1.5">
                      {actionItems.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 bg-slate-50/70"
                        >
                          <label className="flex items-center gap-2 text-xs cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={item.completed}
                              onChange={() => {
                                const next = actionItems.map((a) =>
                                  a.id === item.id ? { ...a, completed: !a.completed } : a
                                );
                                setActionItems(next);
                                void AssessmentRepository.updateAssessmentMeta(
                                  selected.id,
                                  { actionPlan: next },
                                  currentUser
                                ).then(onRefreshAssessments);
                              }}
                              className="rounded border-slate-300 text-[#1E3A5F]"
                            />
                            <span
                              className={`truncate ${
                                item.completed ? 'line-through text-slate-400' : 'text-slate-800'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.dueDate && (
                              <span className="text-[10px] font-mono text-slate-500 bg-white border border-slate-200 rounded px-1.5 py-0.5 shrink-0">
                                {item.dueDate}
                              </span>
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const next = actionItems.filter((a) => a.id !== item.id);
                              setActionItems(next);
                              void AssessmentRepository.updateAssessmentMeta(
                                selected.id,
                                { actionPlan: next },
                                currentUser
                              ).then(onRefreshAssessments);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Remove action step"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* 4. Direct Client Email Delivery with Warm Message */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="pb-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Share Finalized Report to Client Email with Warm Message
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sends directly via connected Google Gmail (or company SMTP) once counselling is complete.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client Email Address
                  </label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Warm Closing Message
                  </label>
                  <textarea
                    rows={5}
                    value={warmMessage}
                    onChange={(e) => setWarmMessage(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md leading-relaxed"
                  />
                </div>

                {!canExportOrEmail && (
                  <div className="p-3 bg-slate-100 border border-slate-200 rounded text-xs text-slate-700">
                    Direct client email sharing requires the <strong>A4 Report Export, Canva Bundle &amp; Email Share</strong> permission allocated by the Super Admin.
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!canExportOrEmail || !loadedReport || busyAction === 'email'}
                    onClick={() => setConfirmAction({ type: 'send_report_email' })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'email'
                        ? 'Sending Report...'
                        : 'Send Final Report to Client Email'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Dialog for Workspace Mutations (Calendar/Meet & Gmail) */}
      {confirmAction && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              {confirmAction.type === 'schedule_meet'
                ? 'Confirm Google Calendar & Meet Invitation'
                : 'Confirm Final Report Email Delivery'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmAction.type === 'schedule_meet'
                ? `Create a Google Calendar event with a live Google Meet video link for "${selected.clientName}" on ${meetDate} at ${meetTime}? Calendar invites will be sent to ${recipientEmail || selected.clientEmail || 'the scheduled calendar'}.`
                : `Send "${selected.clientName}"'s finalized EKASA Global Report and your warm message directly to "${recipientEmail}"?`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void (confirmAction.type === 'schedule_meet'
                    ? executeConfirmedMeetSchedule()
                    : executeConfirmedEmailShare())
                }
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
              >
                {confirmAction.type === 'schedule_meet'
                  ? 'Confirm & Schedule Meet'
                  : 'Confirm & Send Email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

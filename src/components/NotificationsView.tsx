import { useMemo, useState } from 'react';
import {
  Bell,
  Cake,
  HeartHandshake,
  Video,
  Copy,
  Check,
  Mail,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import type { ClientAssessment, TeamMember } from '../types/ekasa';
import { GoogleWorkspaceService } from '../services/GoogleWorkspaceService';
import { ApiClient } from '../services/ApiClient';
import { getCachedWorkspaceAccessToken } from '../services/firebase';

interface NotificationsViewProps {
  assessments: ClientAssessment[];
  currentUser: TeamMember;
  onSelectAssessment?: (assessment: ClientAssessment) => void;
}

interface MilestoneReminder {
  id: string;
  assessment: ClientAssessment;
  kind: 'birthday' | 'anniversary';
  daysUntil: number;
  dateLabel: string;
  defaultMessage: string;
}

function daysUntilNextOccurrence(isoDate: string): number | null {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [, month, day] = parts;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), month - 1, day);
  if (next.getTime() < today.getTime()) {
    next = new Date(now.getFullYear() + 1, month - 1, day);
  }
  const diffDays = Math.round((next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays;
}

export function NotificationsView({
  assessments,
  currentUser,
  onSelectAssessment,
}: NotificationsViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [confirmSend, setConfirmSend] = useState<MilestoneReminder | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const milestones = useMemo<MilestoneReminder[]>(() => {
    const items: MilestoneReminder[] = [];
    for (const a of assessments) {
      if (a.birthDate) {
        const days = daysUntilNextOccurrence(a.birthDate);
        if (days !== null && days <= 30) {
          items.push({
            id: `bday_${a.id}`,
            assessment: a,
            kind: 'birthday',
            daysUntil: days,
            dateLabel: a.birthDate.slice(5),
            defaultMessage: `Warmest Birthday Wishes, ${a.clientName}! May this year bring clarity, joyful growth, vitality, and fulfilment aligned with your highest potential. With warm wishes from ${currentUser.displayName} and Team Arch Point Wellness Pvt. Ltd. (EKASA).`,
          });
        }
      }
      if (a.anniversaryDate) {
        const days = daysUntilNextOccurrence(a.anniversaryDate);
        if (days !== null && days <= 30) {
          items.push({
            id: `anniv_${a.id}`,
            assessment: a,
            kind: 'anniversary',
            daysUntil: days,
            dateLabel: a.anniversaryDate.slice(5),
            defaultMessage: `Happy Anniversary, ${a.clientName}! Wishing you lasting harmony, companionship, and joyful milestones ahead. Warmest regards from ${currentUser.displayName} and Team Arch Point Wellness Pvt. Ltd. (EKASA).`,
          });
        }
      }
    }
    return items.sort((x, y) => x.daysUntil - y.daysUntil);
  }, [assessments, currentUser.displayName]);

  const scheduledMeets = useMemo(
    () =>
      assessments
        .filter((a) => a.counsellingSession?.meetLink)
        .sort(
          (a, b) =>
            new Date(a.counsellingSession!.scheduledStartIso).getTime() -
            new Date(b.counsellingSession!.scheduledStartIso).getTime()
        ),
    [assessments]
  );

  const pendingOnboarding = assessments.filter((a) => a.stage === 'client_submitted' || !a.onboardingVerified);
  const readyForIt = assessments.filter((a) => a.stage === 'onboarding_verified' || a.stage === 'skill_verification');
  const readyForCounselling = assessments.filter(
    (a) => (a.stage === 'finalized' || a.stage === 'core_locked') && a.deliveryStatus === 'not_sent'
  );

  const getDraft = (m: MilestoneReminder) => customDrafts[m.id] ?? m.defaultMessage;

  const handleCopyGreeting = async (m: MilestoneReminder) => {
    await navigator.clipboard.writeText(getDraft(m));
    setCopiedId(m.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const executeConfirmedGreetingSend = async () => {
    if (!confirmSend) return;
    const item = confirmSend;
    setConfirmSend(null);
    setError(null);
    setFeedback(null);

    const toEmail = item.assessment.clientEmail?.trim();
    if (!toEmail) {
      setError(`No email address recorded for ${item.assessment.clientName}.`);
      return;
    }

    setSending(true);
    try {
      const subject =
        item.kind === 'birthday'
          ? `Warm Birthday Wishes from Arch Point Wellness (EKASA), ${item.assessment.clientName}!`
          : `Happy Anniversary Wishes from Arch Point Wellness (EKASA), ${item.assessment.clientName}!`;
      const bodyText = getDraft(item);

      if (getCachedWorkspaceAccessToken()) {
        await GoogleWorkspaceService.sendGmailReport({
          toEmail,
          subject,
          warmMessage: bodyText,
        });
        setFeedback(`${item.kind === 'birthday' ? 'Birthday' : 'Anniversary'} greeting sent to ${toEmail} via Gmail.`);
      } else {
        const res = await ApiClient.sendReportEmail({
          toEmail,
          clientName: item.assessment.clientName,
          clientCode: item.assessment.clientCode,
          htmlContent: `<p>${bodyText.replace(/\n/g, '<br/>')}</p>`,
          markdownContent: bodyText,
          warmMessage: bodyText,
        });
        if (!res.sent) {
          throw new Error(res.message || 'Connect Google Workspace or configure SMTP to dispatch email greetings.');
        }
        setFeedback(`${item.kind === 'birthday' ? 'Birthday' : 'Anniversary'} greeting sent to ${toEmail} via SMTP.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send greeting email.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Notifications, Client Schedule &amp; Birthday/Anniversary Reminders
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Live operational alerts, Google Meet counselling schedule, and pre-drafted client Birthday &amp; Anniversary wishes ready to copy or email.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-md bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Action Queue Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">New Client Submissions</div>
          <div className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">
            {pendingOnboarding.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">IT Processing Queue</div>
          <div className="mt-1 text-2xl font-semibold text-[#1E3A5F] tabular-nums">
            {readyForIt.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Counselling Pending</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {readyForCounselling.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Birthdays &amp; Anniversaries (30d)</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {milestones.length}
          </div>
        </div>
      </div>

      {/* Scheduled Google Meet Sessions */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex items-center gap-2">
          <Video className="w-4 h-4 text-[#1E3A5F]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Client Counselling Schedule (Google Meet)
          </h2>
        </div>

        {scheduledMeets.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No counselling Google Meet sessions scheduled yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {scheduledMeets.map((client) => {
              const sess = client.counsellingSession!;
              return (
                <div
                  key={client.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {client.clientName} ({client.clientCode})
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {new Date(sess.scheduledStartIso).toLocaleString()} · Host: {sess.scheduledByName} · Status: {sess.status.toUpperCase()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {onSelectAssessment && (
                      <button
                        type="button"
                        onClick={() => onSelectAssessment(client)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        Open Dossier
                      </button>
                    )}
                    <a
                      href={sess.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                    >
                      <span>Join Meet</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Birthday & Anniversary Greeting Queue */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#1E3A5F]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Upcoming Client Birthdays &amp; Anniversaries (Ready-to-Send Messages)
          </h2>
        </div>

        {milestones.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No client birthdays or anniversaries fall within the next 30 days.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {milestones.map((m) => (
              <div key={m.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {m.kind === 'birthday' ? (
                      <Cake className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <HeartHandshake className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <div>
                      <span className="text-sm font-semibold text-slate-900">
                        {m.assessment.clientName}
                      </span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-xs font-mono text-slate-500">
                        {m.assessment.clientCode}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs font-semibold text-[#1E3A5F]">
                    {m.daysUntil === 0
                      ? `TODAY (${m.kind === 'birthday' ? 'Birthday' : 'Anniversary'})`
                      : `In ${m.daysUntil} day${m.daysUntil === 1 ? '' : 's'} (${m.dateLabel})`}
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={getDraft(m)}
                  onChange={(e) =>
                    setCustomDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-slate-50/50"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    Email: {m.assessment.clientEmail || 'Not recorded'}
                    {m.assessment.clientPhone ? ` · Phone: ${m.assessment.clientPhone}` : ''}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyGreeting(m)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      {copiedId === m.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === m.id ? 'Copied Greeting' : 'Copy Message'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!m.assessment.clientEmail || sending}
                      onClick={() => setConfirmSend(m)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Send Warm Email</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmSend && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Confirm Greeting Email
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Send this {confirmSend.kind} greeting message to{' '}
              <strong>{confirmSend.assessment.clientName}</strong> ({confirmSend.assessment.clientEmail})?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSend(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedGreetingSend()}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
              >
                Confirm &amp; Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

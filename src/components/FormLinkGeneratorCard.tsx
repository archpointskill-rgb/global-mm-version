import { useEffect, useState } from 'react';
import {
  Link2,
  Copy,
  Check,
  Mail,
  MessageCircle,
  Clock,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Globe,
} from 'lucide-react';
import type { ClientFormInvite, TeamMember } from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { GoogleWorkspaceService } from '../services/GoogleWorkspaceService';
import { ApiClient } from '../services/ApiClient';
import { getCachedWorkspaceAccessToken } from '../services/firebase';

const PUBLIC_BASE_URL_STORAGE_KEY = 'ekasa_public_form_base_url';

function toClientSafeBaseUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  return cleaned.replace(/^(https?:\/\/)ais-dev-/i, '$1ais-pre-');
}

function getInitialBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const saved = window.localStorage.getItem(PUBLIC_BASE_URL_STORAGE_KEY)?.trim();
  if (saved && !saved.includes('ais-dev-')) {
    return saved.replace(/\/+$/, '');
  }
  return toClientSafeBaseUrl(window.location.origin);
}

interface FormLinkGeneratorCardProps {
  currentUser: TeamMember;
  onRefreshAssessments?: () => Promise<void>;
  onOpenClientFormPreview?: () => void;
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSec = Math.floor(msRemaining / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildWhatsAppShareUrl(
  phone: string | undefined,
  inviteUrl: string,
  clientName: string | undefined
): string {
  const digits = (phone || '').replace(/[^\d]/g, '');
  const greeting = clientName?.trim() ? `Namaste ${clientName.trim()},` : 'Namaste,';
  const text = `${greeting}\n\nPlease complete your EKASA Global Client Registration & upload your photos/details using this secure 10-minute link from Arch Point Wellness Pvt. Ltd.:\n${inviteUrl}\n\n(Note: This private link expires automatically in 10 minutes.)`;
  const encodedText = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encodedText}` : `https://wa.me/?text=${encodedText}`;
}

export function FormLinkGeneratorCard({
  currentUser,
  onRefreshAssessments,
  onOpenClientFormPreview,
}: FormLinkGeneratorCardProps) {
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(() => getInitialBaseUrl());
  const [defaultSharedUrl, setDefaultSharedUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? toClientSafeBaseUrl(window.location.origin) : ''
  );
  const [generating, setGenerating] = useState(false);
  const [sendingEmailToken, setSendingEmailToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [invites, setInvites] = useState<ClientFormInvite[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadInvites = async () => {
    try {
      const list = await AssessmentRepository.listRecentFormInvites();
      setInvites(list);
    } catch {
      // Silent fallback if no invites exist yet
    }
  };

  useEffect(() => {
    void loadInvites();
    ApiClient.getPublicAppOriginHint()
      .then((hint) => {
        const candidate = hint.sharedAppUrl || (hint.appUrl ? toClientSafeBaseUrl(hint.appUrl) : '');
        if (!candidate) return;
        const cleanCandidate = candidate.replace(/\/+$/, '');
        setDefaultSharedUrl(cleanCandidate);
        const saved =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(PUBLIC_BASE_URL_STORAGE_KEY)?.trim()
            : '';
        if (!saved || saved.includes('ais-dev-')) {
          setPublicBaseUrl(cleanCandidate);
        }
      })
      .catch(() => {
        // Ignore if endpoint unreachable
      });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handlePublicBaseUrlChange = (value: string) => {
    setPublicBaseUrl(value);
    if (typeof window !== 'undefined') {
      const trimmed = value.trim().replace(/\/+$/, '');
      if (trimmed) {
        window.localStorage.setItem(PUBLIC_BASE_URL_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(PUBLIC_BASE_URL_STORAGE_KEY);
      }
    }
  };

  const buildInviteUrl = (invite: ClientFormInvite): string => {
    const rawOrigin = publicBaseUrl.trim() || defaultSharedUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    const safeOrigin = toClientSafeBaseUrl(rawOrigin);
    return `${safeOrigin}/?intakeToken=${encodeURIComponent(invite.token)}&exp=${invite.expiresAtMs}`;
  };

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setGenerating(true);
    try {
      const created = await AssessmentRepository.createClientFormInvite(
        {
          clientName: clientName.trim() || undefined,
          clientPhone: clientPhone.trim() || undefined,
          clientEmail: clientEmail.trim() || undefined,
        },
        currentUser
      );
      setInvites((prev) => [created, ...prev.slice(0, 14)]);
      setClientName('');
      setClientPhone('');
      setClientEmail('');
      setFeedback('10-minute client intake form link generated. Share via WhatsApp, Email, or Copy Link below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate 10-minute invite link.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (invite: ClientFormInvite) => {
    const url = buildInviteUrl(invite);
    await navigator.clipboard.writeText(url);
    setCopiedToken(invite.token);
    setTimeout(() => setCopiedToken(null), 2200);
  };

  const handleSendViaEmail = async (invite: ClientFormInvite) => {
    setError(null);
    setFeedback(null);
    const targetEmail = (invite.clientEmail || clientEmail).trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setError('Enter a valid Client Email address first to send the form link via Google/Email.');
      return;
    }

    const inviteUrl = buildInviteUrl(invite);
    setSendingEmailToken(invite.token);
    try {
      if (getCachedWorkspaceAccessToken()) {
        await GoogleWorkspaceService.sendGmailReport({
          toEmail: targetEmail,
          subject: 'Your 10-Minute EKASA Global Client Form Link — Arch Point Wellness Pvt. Ltd.',
          warmMessage: `Dear ${invite.clientName || 'Valued Client'},\n\nPlease open your secure EKASA Global registration link below to upload your details and diagnostic photos:\n${inviteUrl}\n\nPlease note this link expires automatically in 10 minutes.\n\nWarm regards,\n${currentUser.displayName}\nTeam Arch Point Wellness Pvt. Ltd. (EKASA)`,
        });
        setFeedback(`Form link sent via Google Gmail to ${targetEmail}.`);
      } else {
        const res = await ApiClient.sendFormInviteEmail({
          toEmail: targetEmail,
          clientName: invite.clientName,
          inviteUrl,
        });
        if (!res.sent) {
          throw new Error(
            res.message ||
              'Connect Google Gmail in the sidebar or configure SMTP to send invite emails directly.'
          );
        }
        setFeedback(`Form link sent via company email to ${targetEmail}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to email form link.');
    } finally {
      setSendingEmailToken(null);
    }
  };

  const handleRevoke = async (token: string) => {
    setError(null);
    try {
      await AssessmentRepository.revokeClientFormInvite(token);
      setInvites((prev) =>
        prev.map((inv) => (inv.token === token ? { ...inv, status: 'revoked' } : inv))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invite link.');
    }
  };

  const latestInvite = invites[0] || null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            10-Minute Client Form Link
          </h2>
          <p className="text-xs text-slate-500">
            Share a single-use form link via WhatsApp or Email. Submissions appear directly in CRM.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onOpenClientFormPreview && (
            <button
              type="button"
              onClick={onOpenClientFormPreview}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              Preview Form
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void loadInvites();
              if (onRefreshAssessments) void onRefreshAssessments();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-md text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleGenerateInvite(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Client Name (Optional Prefill)
          </label>
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="e.g. Aarav Mehta"
            className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            WhatsApp Number (With Country Code)
          </label>
          <input
            type="tel"
            value={clientPhone}
            onChange={(e) => setClientPhone(e.target.value)}
            placeholder="+91 98XXXXXXXX"
            className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Client Email (For Google / Mail Share)
          </label>
          <input
            type="email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="client@gmail.com"
            className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <button
          type="submit"
          disabled={generating}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{generating ? 'Generating...' : 'Generate 10-Min Form Link'}</span>
        </button>
      </form>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 shrink-0">
          <Globe className="w-3.5 h-3.5 text-slate-500" />
          <span>Public URL</span>
        </label>
        <input
          type="url"
          value={publicBaseUrl}
          onChange={(e) => handlePublicBaseUrlChange(e.target.value)}
          placeholder={defaultSharedUrl || 'https://ais-pre-...run.app'}
          className="flex-1 px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
        />
        {defaultSharedUrl && publicBaseUrl !== defaultSharedUrl && (
          <button
            type="button"
            onClick={() => handlePublicBaseUrlChange(defaultSharedUrl)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
          >
            Use Shared URL
          </button>
        )}
      </div>

      {/* Active & Recent Invite Links */}
      {latestInvite && (
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-700">
            Recent Client Intake Links (10-Minute Expiry Window)
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
            {invites.slice(0, 5).map((inv) => {
              const remainingMs = inv.expiresAtMs - nowMs;
              const isExpired = inv.status === 'active' && remainingMs <= 0;
              const effectiveStatus =
                inv.status === 'submitted'
                  ? 'submitted'
                  : inv.status === 'revoked'
                    ? 'revoked'
                    : isExpired
                      ? 'expired'
                      : 'active';
              const inviteUrl = buildInviteUrl(inv);
              const waUrl = buildWhatsAppShareUrl(inv.clientPhone, inviteUrl, inv.clientName);

              return (
                <div
                  key={inv.token}
                  className="p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-slate-50/40"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {inv.clientName || 'Open Client Invite'}
                      </span>
                      {inv.clientPhone && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-600">{inv.clientPhone}</span>
                        </>
                      )}
                      {inv.clientEmail && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-600">{inv.clientEmail}</span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          effectiveStatus === 'active'
                            ? 'text-emerald-700'
                            : effectiveStatus === 'submitted'
                              ? 'text-teal-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {effectiveStatus === 'active'
                          ? `Active ${formatCountdown(remainingMs)}`
                          : effectiveStatus === 'submitted'
                            ? 'Submitted'
                            : effectiveStatus === 'revoked'
                              ? 'Revoked'
                              : 'Expired'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {inviteUrl}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopy(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                    >
                      {copiedToken === inv.token ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedToken === inv.token ? 'Copied' : 'Copy Link'}</span>
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 ${
                        effectiveStatus !== 'active' ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      disabled={effectiveStatus !== 'active' || sendingEmailToken === inv.token}
                      onClick={() => void handleSendViaEmail(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded hover:bg-[#162C49] disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{sendingEmailToken === inv.token ? 'Sending...' : 'Send Mail'}</span>
                    </button>

                    {effectiveStatus === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleRevoke(inv.token)}
                        title="Revoke invite link"
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

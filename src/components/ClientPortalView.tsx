import { useState } from 'react';
import { CheckCircle2, Mail, LogOut, ShieldCheck, Clock } from 'lucide-react';
import type {
  AssessmentMediaRecord,
  ClientFormInvite,
  SkillVerificationRecord,
  TeamMember,
} from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { ApiClient } from '../services/ApiClient';
import { BatchIntakeView } from './BatchIntakeView';

interface ClientPortalViewProps {
  currentUser: TeamMember;
  invite?: ClientFormInvite | null;
  inviteStatusError?: string | null;
  onSignOut: () => void;
  onSuperAdminResetPreview?: () => void;
}

export function ClientPortalView({
  currentUser,
  invite,
  inviteStatusError,
  onSignOut,
  onSuperAdminResetPreview,
}: ClientPortalViewProps) {
  const [submittedInfo, setSubmittedInfo] = useState<{
    clientName: string;
    clientEmail: string;
    emailSentNotice: string;
  } | null>(null);

  const handleClientSubmit = async (payload: {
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
  }) => {
    // Save directly to Firestore — clients have zero read/list access afterwards
    await AssessmentRepository.submitClientSelfIntake(
      payload.intake,
      payload.drafts,
      currentUser,
      {
        mediaAttachments: payload.mediaAttachments,
        inviteToken: invite?.token,
      }
    );

    let emailSentNotice =
      'Confirmation queued with Team Arch Point Wellness Pvt. Ltd. (EKASA).';
    try {
      const emailRes = await ApiClient.sendClientThankYouEmail({
        toEmail: payload.intake.clientEmail,
        clientName: payload.intake.clientName,
      });
      if (emailRes.sent) {
        emailSentNotice = `Thank-you confirmation email dispatched to ${payload.intake.clientEmail}.`;
      } else {
        emailSentNotice =
          'Your registration is saved and shared with our team. A confirmation message is ready for your email.';
      }
    } catch {
      emailSentNotice =
        'Your registration is saved with Team Arch Point Wellness Pvt. Ltd. (EKASA).';
    }

    setSubmittedInfo({
      clientName: payload.intake.clientName,
      clientEmail: payload.intake.clientEmail,
      emailSentNotice,
    });
  };

  if (inviteStatusError) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-red-700">
                Link Unavailable
              </div>
              <h1 className="text-lg font-semibold text-slate-900">
                10-Minute Form Link Expired or Closed
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">{inviteStatusError}</p>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            {onSuperAdminResetPreview && (
              <button
                type="button"
                onClick={onSuperAdminResetPreview}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Return to Staff Workspace
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (submittedInfo) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Registration Received
              </div>
              <h1 className="text-xl font-semibold text-slate-900">
                Thank You for Taking EKASA, {submittedInfo.clientName}!
              </h1>
            </div>
          </div>

          <div className="p-5 bg-slate-50 border border-slate-200 rounded-md space-y-3 text-sm text-slate-700 leading-relaxed">
            <p>
              Thank you for taking EKASA! Your personal details and inputs are being shared and
              are now in process with our wellness and diagnostics specialists.
            </p>
            <p className="font-medium text-slate-900">
              Your personalized EKASA Global Report is on the way and will be ready and shared soon
              with you.
            </p>
            <p className="text-xs font-semibold text-[#1E3A5F] pt-1">
              — Team Arch Point Wellness Pvt. Ltd. (EKASA)
            </p>
          </div>

          <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-md p-3.5">
            <Mail className="w-4 h-4 text-[#1E3A5F] shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-slate-800">{submittedInfo.emailSentNotice}</div>
              <div className="text-slate-500 mt-0.5">
                Registered Email: {submittedInfo.clientEmail}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              <span>Client session completed · Portal access closed for data privacy</span>
            </div>
            <div className="flex items-center gap-2">
              {onSuperAdminResetPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedInfo(null);
                    onSuperAdminResetPreview();
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Return to Staff Workspace
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <BatchIntakeView
      mode="client"
      expiresAtMs={invite?.expiresAtMs}
      initialPrefill={{
        clientName: invite?.clientName || currentUser.displayName,
        clientEmail: invite?.clientEmail || currentUser.email,
        clientPhone: invite?.clientPhone || '',
      }}
      onCompleteBatchOnboarding={handleClientSubmit}
    />
  );
}

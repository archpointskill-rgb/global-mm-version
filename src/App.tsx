/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  FolderKanban,
  Upload,
  SlidersHorizontal,
  FileText,
  BookOpen,
  ShieldCheck,
  UserCheck,
  Video,
  Bell,
  User,
  LogOut,
  Menu,
  X,
  RefreshCw,
  LayoutDashboard,
  Users,
} from 'lucide-react';
import {
  auth,
  getCachedWorkspaceAccessToken,
  signInWithGoogleBasic,
  signInWithGoogleWorkspace,
  signOutWorkspace,
} from './services/firebase';
import { AssessmentRepository } from './services/AssessmentRepository';
import { AUTH_ENABLED } from './services/authConfig';
import { LocalBackendAdapter } from './services/LocalBackendAdapter';
import { ApiClient } from './services/ApiClient';
import {
  getEffectivePermissions,
  type AssessmentMediaRecord,
  type AstrologyData,
  type ChakraData,
  type ClientAssessment,
  type ClientFormInvite,
  type DeliveryStatus,
  type FaceReadingData,
  type FeaturePermission,
  type HandwritingData,
  type LockedReportDocument,
  type PalmReadingData,
  type SkillId,
  type SkillVerificationRecord,
  type StaffDirectoryEntry,
  type TeamMember,
  type TeamRole,
  type VoiceAcousticData,
} from './types/ekasa';
import { buildDeterministicPhrasing } from './utils/ekasaReportHelpers';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { ClientPortalView } from './components/ClientPortalView';
import { EmployeeOnboardingView } from './components/EmployeeOnboardingView';
import { AssessmentsListView } from './components/AssessmentsListView';
import { BatchIntakeView, type BatchIntakePrefill } from './components/BatchIntakeView';
import { SkillWorkbench } from './components/SkillWorkbench';
import { ReportPreviewView } from './components/ReportPreviewView';
import { CounsellingPortalView } from './components/CounsellingPortalView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { SkillsReferenceView } from './components/SkillsReferenceView';
import { TeamGovernanceView } from './components/TeamGovernanceView';
import { ClientComparisonView } from './components/ClientComparisonView';

type WorkspaceView =
  | 'dashboard'
  | 'client_portal'
  | 'employee_desk'
  | 'assessments'
  | 'batch_intake'
  | 'workbench'
  | 'report'
  | 'counselling'
  | 'comparison'
  | 'notifications'
  | 'skills'
  | 'team'
  | 'profile';

type NavGroup = 'Workspace' | 'Processing & Delivery' | 'Administration';

interface NavModule {
  id: WorkspaceView;
  label: string;
  group: NavGroup;
  icon: typeof FolderKanban;
  anyOfPermissions?: FeaturePermission[];
  alwaysVisible?: boolean;
  requiresAssessment?: boolean;
}

const MODULE_NAV_ITEMS: NavModule[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    group: 'Workspace',
    icon: LayoutDashboard,
    anyOfPermissions: ['onboarding_desk', 'batch_upload', 'it_workbench'],
  },
  {
    id: 'employee_desk',
    label: 'CRM & Onboarding',
    group: 'Workspace',
    icon: UserCheck,
    anyOfPermissions: ['onboarding_desk'],
  },
  {
    id: 'batch_intake',
    label: 'New Client Upload',
    group: 'Workspace',
    icon: Upload,
    anyOfPermissions: ['batch_upload'],
  },
  {
    id: 'assessments',
    label: 'IT Dossiers',
    group: 'Processing & Delivery',
    icon: FolderKanban,
    anyOfPermissions: ['it_workbench', 'onboarding_desk'],
  },
  {
    id: 'workbench',
    label: 'IT Workbench',
    group: 'Processing & Delivery',
    icon: SlidersHorizontal,
    anyOfPermissions: ['it_workbench'],
    requiresAssessment: true,
  },
  {
    id: 'counselling',
    label: 'Counselling & Meet',
    group: 'Processing & Delivery',
    icon: Video,
    anyOfPermissions: ['counselling_portal'],
  },
  {
    id: 'comparison',
    label: 'Compare Clients',
    group: 'Processing & Delivery',
    icon: Users,
    anyOfPermissions: ['counselling_portal', 'it_workbench', 'report_export_delivery'],
  },
  {
    id: 'report',
    label: 'A4 Report & Export',
    group: 'Processing & Delivery',
    icon: FileText,
    anyOfPermissions: ['report_export_delivery'],
    requiresAssessment: true,
  },
  {
    id: 'notifications',
    label: 'Alerts & Schedule',
    group: 'Processing & Delivery',
    icon: Bell,
    anyOfPermissions: ['notifications_birthdays'],
  },
  {
    id: 'skills',
    label: 'Skills Studio',
    group: 'Administration',
    icon: BookOpen,
    anyOfPermissions: ['skills_zip_editor', 'it_workbench', 'counselling_portal'],
  },
  {
    id: 'team',
    label: 'Team & Permissions',
    group: 'Administration',
    icon: ShieldCheck,
    anyOfPermissions: ['team_admin_panel'],
  },
  {
    id: 'client_portal',
    label: 'Client Form Page',
    group: 'Administration',
    icon: UserCheck,
    anyOfPermissions: ['client_portal_access'],
  },
  {
    id: 'profile',
    label: 'Profile & CV',
    group: 'Administration',
    icon: User,
    alwaysVisible: true,
  },
];

function isNavModulePermitted(member: TeamMember, item: NavModule): boolean {
  if (member.role === 'super_admin') return true;
  if (item.alwaysVisible) return true;
  if (!item.anyOfPermissions || item.anyOfPermissions.length === 0) return true;
  const perms = getEffectivePermissions(member);
  return item.anyOfPermissions.some((perm) => perms.has(perm));
}

function defaultViewForMember(member: TeamMember): WorkspaceView {
  if (member.role === 'client') return 'client_portal';
  if (member.role === 'super_admin') return 'dashboard';

  const preferredByRole: Record<TeamRole, WorkspaceView> = {
    client: 'client_portal',
    employee: 'dashboard',
    it_processor: 'dashboard',
    counsellor: 'counselling',
    admin: 'dashboard',
    super_admin: 'dashboard',
  };

  const preferredView = preferredByRole[member.role] || 'dashboard';
  const preferredItem = MODULE_NAV_ITEMS.find((item) => item.id === preferredView);
  if (preferredItem && isNavModulePermitted(member, preferredItem)) {
    return preferredView;
  }
  const firstPermitted = MODULE_NAV_ITEMS.find(
    (item) => !item.requiresAssessment && isNavModulePermitted(member, item)
  );
  return firstPermitted ? firstPermitted.id : 'profile';
}

function parseIncomingSuiteHandoff(): {
  hasHandoff: boolean;
  prefill?: BatchIntakePrefill;
} {
  if (typeof window === 'undefined') {
    return { hasHandoff: false };
  }
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  const hasPrefillData =
    params.has('clientName') ||
    params.has('birthDate') ||
    params.has('sourcePlan') ||
    viewParam === 'batch_intake';

  if (!hasPrefillData) {
    return { hasHandoff: false };
  }

  const rawGender = params.get('gender');
  const gender: 'female' | 'male' | 'other' | undefined =
    rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
      ? rawGender
      : undefined;

  return {
    hasHandoff: true,
    prefill: {
      clientName: params.get('clientName') || undefined,
      clientEmail: params.get('clientEmail') || undefined,
      gender,
      birthDate: params.get('birthDate') || undefined,
      birthTime: params.get('birthTime') || undefined,
      birthPlace: params.get('birthPlace') || undefined,
      latitude: params.get('latitude') || undefined,
      longitude: params.get('longitude') || undefined,
      timezoneOffset: params.get('timezoneOffset') || undefined,
      sourcePlan: params.get('sourcePlan') || undefined,
    },
  };
}

function parseIncomingInviteToken(): {
  token: string | null;
  urlExpMs: number | null;
} {
  if (typeof window === 'undefined') {
    return { token: null, urlExpMs: null };
  }
  const params = new URLSearchParams(window.location.search);
  const token = params.get('intakeToken')?.trim() || null;
  const rawExp = Number(params.get('exp'));
  return {
    token,
    urlExpMs: Number.isFinite(rawExp) && rawExp > 0 ? rawExp : null,
  };
}

function EkasaWorkspace() {
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<TeamMember | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceConnected, setWorkspaceConnected] = useState(false);

  const [incomingInvite] = useState(() => parseIncomingInviteToken());
  const [inviteBypassed, setInviteBypassed] = useState(false);
  const [activeInvite, setActiveInvite] = useState<ClientFormInvite | null>(null);
  const [inviteStatusError, setInviteStatusError] = useState<string | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(Boolean(incomingInvite.token));

  const [initialHandoff] = useState(() => parseIncomingSuiteHandoff());
  const [activeView, setActiveView] = useState<WorkspaceView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [assessments, setAssessments] = useState<ClientAssessment[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<StaffDirectoryEntry[]>([]);
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [selectedAssessment, setSelectedAssessment] = useState<ClientAssessment | null>(null);
  const [crmFocusAssessmentId, setCrmFocusAssessmentId] = useState<string | null>(null);
  const [skillsMap, setSkillsMap] = useState<Partial<Record<SkillId, SkillVerificationRecord>>>({});
  const [lockedReport, setLockedReport] = useState<LockedReportDocument | null>(null);

  const syncSkillOverridesFromFirestore = useCallback(async () => {
    try {
      const savedSkills = await AssessmentRepository.listSkillVersions();
      for (const skillRec of Object.values(savedSkills)) {
        if (!skillRec) continue;
        await ApiClient.overrideSkillDefinition({
          skillId: skillRec.id,
          version: skillRec.version,
          title: skillRec.title,
          methodology: skillRec.methodology,
          markdownRulebook: skillRec.markdownRulebook,
          mandatoryChecks: skillRec.mandatoryChecks,
        });
      }
    } catch {
      // Non-fatal if custom skill overrides not present yet
    }
  }, []);

  const refreshAllStaffData = useCallback(async () => {
    setLoadingAssessments(true);
    try {
      const [list, directory] = await Promise.all([
        AssessmentRepository.listAssessments(),
        AssessmentRepository.listStaffDirectory(),
      ]);
      setAssessments(list);
      setStaffDirectory(directory);
      setSelectedAssessment((prev) =>
        prev ? list.find((item) => item.id === prev.id) ?? prev : null
      );
    } finally {
      setLoadingAssessments(false);
    }
  }, []);

  const loadAssessmentDetail = useCallback(async (assessment: ClientAssessment) => {
    setSelectedAssessment(assessment);
    const [loadedSkills, loadedReport] = await Promise.all([
      AssessmentRepository.getSkills(assessment.id),
      AssessmentRepository.getLockedReport(assessment.id),
    ]);
    setSkillsMap(loadedSkills);
    setLockedReport(loadedReport);
  }, []);

  useEffect(() => {
    if (!AUTH_ENABLED) {
      const localProfile = LocalBackendAdapter.getCurrentUser();
      setIsAuthenticated(true);
      setCurrentUser(localProfile);
      setWorkspaceConnected(false);
      setAuthError(null);
      setActiveView(initialHandoff.hasHandoff ? 'batch_intake' : 'dashboard');
      setLoadingInvite(false);
      void Promise.all([refreshAllStaffData(), syncSkillOverridesFromFirestore()]).finally(() => {
        setAuthLoading(false);
      });
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      if (!user) {
        setIsAuthenticated(false);
        setCurrentUser(null);
        setAssessments([]);
        setSelectedAssessment(null);
        setWorkspaceConnected(false);
        setAuthLoading(false);
        return;
      }

      setIsAuthenticated(true);
      setWorkspaceConnected(Boolean(getCachedWorkspaceAccessToken()));
      try {
        const profile = await AssessmentRepository.ensureCurrentUserProfile({
          isClientInvite: Boolean(incomingInvite.token),
        });
        setCurrentUser(profile);

        if (incomingInvite.token) {
          setLoadingInvite(true);
          try {
            const inv = await AssessmentRepository.getClientFormInvite(incomingInvite.token);
            if (!inv) {
              setInviteStatusError('This client form link is invalid or could not be found.');
              setActiveInvite(null);
            } else if (inv.status === 'submitted') {
              setInviteStatusError('This client form link has already been submitted.');
              setActiveInvite(inv);
            } else if (inv.status === 'revoked') {
              setInviteStatusError('This client form link was revoked by Arch Point Wellness.');
              setActiveInvite(inv);
            } else if (Date.now() > inv.expiresAtMs) {
              setInviteStatusError('This 10-minute client form link has expired. Please request a fresh link.');
              setActiveInvite(inv);
            } else {
              setInviteStatusError(null);
              setActiveInvite(inv);
            }
          } catch {
            setInviteStatusError('Unable to verify this 10-minute invite link.');
          } finally {
            setLoadingInvite(false);
          }
          setActiveView('client_portal');
        } else if (profile.role === 'client') {
          setActiveView('client_portal');
        } else if (profile.status === 'active') {
          const canBatch =
            profile.role === 'super_admin' ||
            getEffectivePermissions(profile).has('batch_upload');
          setActiveView(
            initialHandoff.hasHandoff && canBatch
              ? 'batch_intake'
              : defaultViewForMember(profile)
          );
          await Promise.all([
            refreshAllStaffData(),
            syncSkillOverridesFromFirestore(),
          ]);
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to initialize your profile.'
        );
      } finally {
        setAuthLoading(false);
      }
    });

    return unsubscribe;
  }, [initialHandoff.hasHandoff, refreshAllStaffData, syncSkillOverridesFromFirestore]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogleBasic();
      setWorkspaceConnected(Boolean(getCachedWorkspaceAccessToken()));
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    }
  };

  const handleRefreshAccess = async () => {
    setAuthError(null);
    try {
      const profile = await AssessmentRepository.ensureCurrentUserProfile({
        isClientInvite: Boolean(incomingInvite.token),
      });
      setCurrentUser(profile);
      if (profile.role === 'client') {
        setActiveView('client_portal');
      } else if (profile.status === 'active') {
        const canBatch =
          profile.role === 'super_admin' ||
          getEffectivePermissions(profile).has('batch_upload');
        setActiveView(
          initialHandoff.hasHandoff && canBatch
            ? 'batch_intake'
            : defaultViewForMember(profile)
        );
        await Promise.all([
          refreshAllStaffData(),
          syncSkillOverridesFromFirestore(),
        ]);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to refresh portal permissions.'
      );
    }
  };

  const handleReconnectWorkspace = async () => {
    setAuthError(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setWorkspaceConnected(Boolean(res.accessToken));
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to refresh Google Workspace permissions.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutWorkspace();
  };

  const handleSelectAssessment = async (
    assessment: ClientAssessment,
    targetView: WorkspaceView = 'workbench'
  ) => {
    await loadAssessmentDetail(assessment);
    setActiveView(targetView);
    setMobileMenuOpen(false);
  };

  const handleCompleteStaffBatchOnboarding = async (payload: {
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
    if (!currentUser) return;
    const created = await AssessmentRepository.createAssessment(payload.intake, currentUser);
    await AssessmentRepository.saveBatchSkillDrafts(
      created.id,
      payload.drafts,
      currentUser,
      payload.mediaAttachments
    );
    await refreshAllStaffData();
    await loadAssessmentDetail(created);
    setActiveView(currentUser.role === 'employee' ? 'employee_desk' : 'workbench');
  };

  const handleCompleteAndGenerateReport = async (payload: {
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
    if (!currentUser) return;
    const created = await AssessmentRepository.createAssessment(payload.intake, currentUser);

    const draftById = new Map<SkillId, SkillVerificationRecord>();
    for (const d of payload.drafts) {
      draftById.set(d.skillId, d);
    }

    const faceInput = draftById.get('face')!.structuredData as unknown as FaceReadingData;
    const palmInput = draftById.get('palm')!.structuredData as unknown as PalmReadingData;
    const hwInput = draftById.get('handwriting')!.structuredData as unknown as HandwritingData;
    const astroInput = draftById.get('astrology')!.structuredData as unknown as AstrologyData;
    const voiceInput = draftById.get('voice')!.structuredData as unknown as VoiceAcousticData;
    const chakraInput = draftById.get('chakra')!.structuredData as unknown as ChakraData;

    const notesBySkill: Partial<Record<SkillId, string>> = {};
    for (const d of payload.drafts) {
      if (d.verifiedNotes) notesBySkill[d.skillId] = d.verifiedNotes;
    }

    const result = await ApiClient.processAndGenerateReport({
      clientName: payload.intake.clientName,
      gender: payload.intake.gender,
      birthDetails: {
        birthDate: payload.intake.birthDate,
        birthTime: payload.intake.birthTime,
        latitude: payload.intake.latitude,
        longitude: payload.intake.longitude,
        timezoneOffset: payload.intake.timezoneOffset,
      },
      inputs: {
        face: faceInput,
        palm: palmInput,
        handwriting: hwInput,
        astrology: astroInput,
        voice: voiceInput,
        chakra: chakraInput,
      },
      notesBySkill,
      recomputeAstrology: false,
    });

    const confirmedSkills: SkillVerificationRecord[] = payload.drafts.map((d) => ({
      ...d,
      status: 'confirmed',
      structuredData:
        d.skillId === 'astrology'
          ? (result.astrology as unknown as Record<string, unknown>)
          : d.structuredData,
      confirmedByUid: currentUser.uid,
      confirmedByName: currentUser.displayName,
    }));

    await AssessmentRepository.confirmAllSkillsBatch(
      created.id,
      confirmedSkills,
      currentUser,
      payload.mediaAttachments
    );

    const finalPhrasing =
      result.phrasing ||
      buildDeterministicPhrasing(payload.intake.clientName, result.coreData, notesBySkill);

    await AssessmentRepository.saveLockedReport(
      created.id,
      {
        reportId: 'current',
        status: 'core_locked',
        integrityHash: result.integrityHash,
        coreData: result.coreData,
        phrasing: finalPhrasing,
        lockedByUid: currentUser.uid,
        lockedByName: currentUser.displayName,
      },
      false,
      currentUser
    );

    const updatedAssessment: ClientAssessment = {
      ...created,
      stage: 'core_locked',
      skillsConfirmedCount: Math.min(6, Math.max(confirmedSkills.length, 5)),
      coreHash: result.integrityHash,
      reportGeneratedAt: new Date().toISOString(),
    };
    await Promise.all([loadAssessmentDetail(updatedAssessment), refreshAllStaffData()]);
    setActiveView(hasPerm('report_export_delivery') ? 'report' : 'workbench');
  };

  const handleSaveSkill = async (
    skill: SkillVerificationRecord,
    confirmedCountAfter: number
  ) => {
    if (!selectedAssessment || !currentUser) return;
    await AssessmentRepository.saveSkillVerification(
      selectedAssessment.id,
      skill,
      confirmedCountAfter,
      currentUser
    );
    await Promise.all([loadAssessmentDetail(selectedAssessment), refreshAllStaffData()]);
  };

  const handleConfirmSkillsBatch = async (skills: SkillVerificationRecord[]) => {
    if (!selectedAssessment || !currentUser) return;
    await AssessmentRepository.confirmAllSkillsBatch(
      selectedAssessment.id,
      skills,
      currentUser
    );
    await Promise.all([loadAssessmentDetail(selectedAssessment), refreshAllStaffData()]);
  };

  const handleLockCoreAndSave = async (
    report: Omit<LockedReportDocument, 'createdAt' | 'updatedAt'>,
    isExisting: boolean
  ) => {
    if (!selectedAssessment || !currentUser) return;
    await AssessmentRepository.saveLockedReport(
      selectedAssessment.id,
      report,
      isExisting,
      currentUser
    );
    await Promise.all([loadAssessmentDetail(selectedAssessment), refreshAllStaffData()]);
  };

  const handleFinalizeReport = async (phrasing: LockedReportDocument['phrasing']) => {
    if (!selectedAssessment || !currentUser) return;
    await AssessmentRepository.finalizeReport(selectedAssessment.id, phrasing, currentUser);
    await Promise.all([loadAssessmentDetail(selectedAssessment), refreshAllStaffData()]);
  };

  const handleUpdateDeliveryStatus = async (
    status: DeliveryStatus,
    clientEmail: string
  ) => {
    if (!selectedAssessment || !currentUser) return;
    await AssessmentRepository.saveCounsellingSessionAndNotes(
      selectedAssessment.id,
      { deliveryStatus: status, clientEmail },
      currentUser,
      `Updated report delivery status to ${status}`
    );
    await Promise.all([loadAssessmentDetail(selectedAssessment), refreshAllStaffData()]);
  };

  // Notification badge counter
  const alertCount = useMemo(() => {
    if (!currentUser) return 0;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let milestoneCount = 0;
    for (const a of assessments) {
      for (const dateStr of [a.birthDate, a.anniversaryDate]) {
        if (!dateStr) continue;
        const [, m, d] = dateStr.split('-').map(Number);
        if (!m || !d) continue;
        let occ = new Date(now.getFullYear(), m - 1, d);
        if (occ < today) occ = new Date(now.getFullYear() + 1, m - 1, d);
        const diff = Math.round((occ.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        if (diff <= 14) milestoneCount += 1;
      }
    }
    const queueCount =
      currentUser.role === 'employee'
        ? assessments.filter((a) => a.stage === 'client_submitted').length
        : currentUser.role === 'counsellor'
          ? assessments.filter((a) => a.stage === 'finalized' && a.deliveryStatus === 'not_sent').length
          : assessments.filter((a) => a.stage === 'client_submitted' || a.stage === 'onboarding_verified').length;
    return milestoneCount + queueCount;
  }, [assessments, currentUser]);

  // 0. Strict Form-Only Access when opened via 10-minute ?intakeToken= link
  if (incomingInvite.token && !inviteBypassed) {
    const preExpired =
      incomingInvite.urlExpMs !== null && Date.now() > incomingInvite.urlExpMs;

    if (authLoading || loadingInvite) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="text-sm text-slate-600">
            Verifying your 10-minute EKASA client intake link...
          </div>
        </div>
      );
    }

    if (!isAuthenticated || !currentUser) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-7 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                Arch Point Wellness Pvt. Ltd.
              </div>
              <h1 className="text-xl font-bold text-[#1E3A5F] mt-0.5">
                EKASA Global — 10-Minute Client Form
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                Private form-only link for uploading your personal details and diagnostic photos.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}

            {preExpired ? (
              <div className="p-4 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
                This 10-minute client form link has expired. Please request a fresh link from Team Arch Point Wellness Pvt. Ltd.
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="w-full py-2.5 px-4 bg-[#1E3A5F] text-white text-sm font-medium rounded-md hover:bg-[#162C49]"
                >
                  Continue with Google to Fill Form
                </button>
                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  Opening from WhatsApp on mobile? If sign-in does not open, tap the top-right menu and select &quot;Open in Chrome / Browser&quot;.
                </p>
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
          <span className="text-base font-bold tracking-tight text-[#1E3A5F]">
            Arch Point Wellness Pvt. Ltd. · EKASA 10-Min Intake Form
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-600 hidden sm:inline">{currentUser.email}</span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>
        <main className="p-4 sm:p-8 max-w-6xl mx-auto">
          <ClientPortalView
            currentUser={currentUser}
            invite={activeInvite}
            inviteStatusError={inviteStatusError}
            onSignOut={() => void handleSignOut()}
            onSuperAdminResetPreview={
              currentUser.role === 'super_admin'
                ? () => {
                    setInviteBypassed(true);
                    void refreshAllStaffData();
                    setActiveView('employee_desk');
                  }
                : undefined
            }
          />
        </main>
      </div>
    );
  }

  // 1. Auth Loading / Signed Out / Pending Approval Gate
  if (authLoading || !isAuthenticated || !currentUser || currentUser.status !== 'active') {
    return (
      <AuthGate
        loading={authLoading}
        isAuthenticated={isAuthenticated}
        member={currentUser}
        errorMessage={authError}
        onSignIn={() => void handleSignIn()}
        onRefreshAccess={handleRefreshAccess}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  // 2. Strict Client Isolation Portal (Zero internal staff modules, client tables, or notifications)
  if (currentUser.role === 'client') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
          <div>
            <span className="text-base font-bold tracking-tight text-[#1E3A5F]">
              Arch Point Wellness Pvt. Ltd. · EKASA Global
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-600 hidden sm:inline">{currentUser.email}</span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>
        <main className="p-4 sm:p-8 max-w-6xl mx-auto">
          <ClientPortalView currentUser={currentUser} onSignOut={() => void handleSignOut()} />
        </main>
      </div>
    );
  }

  const effectivePerms = getEffectivePermissions(currentUser);
  const isSuperAdmin = currentUser.role === 'super_admin';
  const hasPerm = (perm: FeaturePermission) => isSuperAdmin || effectivePerms.has(perm);

  const visibleNavItems = MODULE_NAV_ITEMS.filter((item) =>
    isNavModulePermitted(currentUser, item)
  );
  const activeNavTitle =
    visibleNavItems.find((n) => n.id === activeView)?.label || 'Workspace';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Module-Wise Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
            Arch Point Wellness
          </div>
          <div className="text-lg font-bold tracking-tight text-[#1E3A5F] whitespace-nowrap">
            EKASA Global
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          {(['Workspace', 'Processing & Delivery', 'Administration'] as const).map((groupName) => {
            const groupItems = visibleNavItems.filter((item) => item.group === groupName);
            if (groupItems.length === 0) return null;
            return (
              <div key={groupName} className="space-y-1">
                <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400 tracking-wide">
                  {groupName}
                </div>
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const disabled = Boolean(item.requiresAssessment && !selectedAssessment);
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setActiveView(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1E3A5F] text-white'
                          : disabled
                            ? 'text-slate-300 cursor-not-allowed'
                            : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'notifications' && alertCount > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            active ? 'text-white/90' : 'text-amber-700 font-semibold'
                          }`}
                        >
                          {alertCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {currentUser.displayName}
            </div>
            <div className="text-[11px] text-slate-500 uppercase font-medium truncate">
              {currentUser.role.replace('_', ' ')}
            </div>
          </div>

          {AUTH_ENABLED && !workspaceConnected && (
            <button
              type="button"
              onClick={() => void handleReconnectWorkspace()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Authorize Google Workspace</span>
            </button>
          )}

          {AUTH_ENABLED && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Module Header Bar */}
        <header className="no-print h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-600 truncate">
              <span className="font-medium text-slate-900">{activeNavTitle}</span>
              {selectedAssessment && (activeView === 'workbench' || activeView === 'report') && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="truncate font-mono text-xs text-slate-500">
                    {selectedAssessment.clientCode} ({selectedAssessment.clientName})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hasPerm('notifications_birthdays') && (
              <button
                type="button"
                onClick={() => setActiveView('notifications')}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                title="Notifications, Birthdays & Meet Schedule"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Alerts</span>
                {alertCount > 0 && (
                  <span className="px-1.5 py-0.2 text-[11px] font-mono bg-amber-100 text-amber-800 rounded">
                    {alertCount}
                  </span>
                )}
              </button>
            )}

            {hasPerm('batch_upload') && activeView !== 'batch_intake' && activeView !== 'dashboard' && (
              <button
                type="button"
                onClick={() => setActiveView('batch_intake')}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap"
              >
                New Client Upload
              </button>
            )}
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print lg:hidden bg-white border-b border-slate-200 p-3 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const disabled = Boolean(item.requiresAssessment && !selectedAssessment);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md ${
                    activeView === item.id
                      ? 'bg-[#1E3A5F] text-white'
                      : disabled
                        ? 'text-slate-300'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {authError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {authError}
            </div>
          )}

          {activeView === 'dashboard' &&
            (hasPerm('onboarding_desk') || hasPerm('batch_upload') || hasPerm('it_workbench')) && (
              <DashboardView
                assessments={assessments}
                loading={loadingAssessments}
                currentUser={currentUser}
                canOnboarding={hasPerm('onboarding_desk')}
                canBatchUpload={hasPerm('batch_upload')}
                canItWorkbench={hasPerm('it_workbench')}
                canCounselling={hasPerm('counselling_portal')}
                canClientFormPreview={hasPerm('client_portal_access')}
                onRefreshAssessments={refreshAllStaffData}
                onOpenBatchUpload={() => setActiveView('batch_intake')}
                onOpenClientFormPreview={() => setActiveView('client_portal')}
                onOpenOnboardingDesk={(item) => {
                  if (item) setCrmFocusAssessmentId(item.id);
                  setActiveView('employee_desk');
                }}
                onOpenItWorkbench={(item) => void handleSelectAssessment(item, 'workbench')}
                onOpenCounselling={() => setActiveView('counselling')}
              />
            )}

          {activeView === 'employee_desk' && hasPerm('onboarding_desk') && (
            <EmployeeOnboardingView
              assessments={assessments}
              staffDirectory={staffDirectory}
              currentUser={currentUser}
              initialSelectedId={crmFocusAssessmentId}
              onRefreshAssessments={refreshAllStaffData}
              onOpenInItWorkbench={
                hasPerm('it_workbench')
                  ? (item) => void handleSelectAssessment(item, 'workbench')
                  : undefined
              }
            />
          )}

          {activeView === 'assessments' && (hasPerm('it_workbench') || hasPerm('onboarding_desk')) && (
            <AssessmentsListView
              assessments={assessments}
              loading={loadingAssessments}
              currentUser={currentUser}
              onSelectAssessment={(item) =>
                void handleSelectAssessment(
                  item,
                  hasPerm('it_workbench') ? 'workbench' : 'employee_desk'
                )
              }
              onViewReport={
                hasPerm('report_export_delivery')
                  ? (item) => void handleSelectAssessment(item, 'report')
                  : undefined
              }
              onOpenBatchOnboarding={() =>
                setActiveView(hasPerm('batch_upload') ? 'batch_intake' : 'employee_desk')
              }
              onRefreshAssessments={refreshAllStaffData}
            />
          )}

          {activeView === 'batch_intake' && hasPerm('batch_upload') && (
            <BatchIntakeView
              mode="staff"
              initialPrefill={initialHandoff.prefill}
              canGenerateReport={hasPerm('it_workbench')}
              onCancel={() =>
                setActiveView(
                  hasPerm('onboarding_desk') || hasPerm('it_workbench')
                    ? 'dashboard'
                    : 'profile'
                )
              }
              onCompleteBatchOnboarding={handleCompleteStaffBatchOnboarding}
              onCompleteAndGenerateReport={
                hasPerm('it_workbench') ? handleCompleteAndGenerateReport : undefined
              }
            />
          )}

          {activeView === 'workbench' && selectedAssessment && hasPerm('it_workbench') && (
            <SkillWorkbench
              assessment={selectedAssessment}
              skills={skillsMap}
              lockedReport={lockedReport}
              currentUser={currentUser}
              onSaveSkill={handleSaveSkill}
              onConfirmSkillsBatch={handleConfirmSkillsBatch}
              onLockCoreAndSave={handleLockCoreAndSave}
              onFinalizeReport={handleFinalizeReport}
              onOpenReportPreview={() => setActiveView('report')}
            />
          )}

          {activeView === 'counselling' && hasPerm('counselling_portal') && (
            <CounsellingPortalView
              assessments={assessments}
              currentUser={currentUser}
              canExportOrEmail={hasPerm('report_export_delivery')}
              onRefreshAssessments={refreshAllStaffData}
              onReconnectWorkspace={handleReconnectWorkspace}
              onOpenFullA4Report={(item) => void handleSelectAssessment(item, 'report')}
            />
          )}

          {activeView === 'comparison' && (
            <ClientComparisonView
              assessments={assessments}
              onOpenReport={(item) => void handleSelectAssessment(item, 'report')}
            />
          )}

          {activeView === 'report' && selectedAssessment && hasPerm('report_export_delivery') && (
            <ReportPreviewView
              assessment={selectedAssessment}
              report={lockedReport}
              skills={skillsMap}
              onBackToWorkbench={() =>
                setActiveView(
                  hasPerm('it_workbench') ? 'workbench' : 'counselling'
                )
              }
              onUpdateDeliveryStatus={handleUpdateDeliveryStatus}
              onSavePhrasing={handleFinalizeReport}
            />
          )}

          {activeView === 'notifications' && hasPerm('notifications_birthdays') && (
            <NotificationsView
              assessments={assessments}
              currentUser={currentUser}
              onSelectAssessment={(item) =>
                void handleSelectAssessment(
                  item,
                  hasPerm('counselling_portal') && !hasPerm('it_workbench')
                    ? 'counselling'
                    : hasPerm('it_workbench')
                      ? 'workbench'
                      : 'employee_desk'
                )
              }
            />
          )}

          {activeView === 'skills' &&
            (hasPerm('skills_zip_editor') || hasPerm('it_workbench') || hasPerm('counselling_portal')) && (
              <SkillsReferenceView
                currentUser={currentUser}
                isCloudSignedIn={true}
                canEditSkillsOverride={hasPerm('skills_zip_editor')}
              />
            )}

          {activeView === 'team' && hasPerm('team_admin_panel') && (
            <TeamGovernanceView
              currentUser={currentUser}
              activeAssessment={selectedAssessment}
              onMemberUpdated={async () => {
                const updatedProfile = await AssessmentRepository.ensureCurrentUserProfile();
                setCurrentUser(updatedProfile);
              }}
            />
          )}

          {activeView === 'profile' && (
            <ProfileSettingsView
              currentUser={currentUser}
              onProfileUpdated={(updated) => setCurrentUser(updated)}
              onDataRestored={refreshAllStaffData}
            />
          )}

          {activeView === 'client_portal' && hasPerm('client_portal_access') && (
            <ClientPortalView
              currentUser={currentUser}
              onSignOut={() => void handleSignOut()}
              onSuperAdminResetPreview={() => setActiveView(defaultViewForMember(currentUser))}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EkasaWorkspace />
    </ErrorBoundary>
  );
}

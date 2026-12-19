import {
  ALL_FEATURE_PERMISSIONS,
  VOLUMETRIC_LIMITS,
  type AssessmentMediaId,
  type AssessmentMediaRecord,
  type AuditLogEntry,
  type ClientAssessment,
  type ClientFormInvite,
  type CounsellingActionItem,
  type CounsellingSessionInfo,
  type DeliveryStatus,
  type EmailRoleAssignment,
  type FeaturePermission,
  type LockedReportDocument,
  type MemberStatus,
  type PaymentStatus,
  type SkillId,
  type SkillVerificationRecord,
  type SkillVersionRecord,
  type StaffDirectoryEntry,
  type StaffRole,
  type TeamMember,
  type TeamMemberCV,
  type TeamRole,
} from '../types/ekasa';

const STORE_KEY = 'ekasa_global_workspace_local_v2';

export const LOCAL_WORKSPACE_USER: TeamMember = {
  uid: 'local_workspace_admin',
  displayName: 'EKASA Workspace',
  email: 'archpointmultimedia@gmail.com',
  role: 'super_admin',
  status: 'active',
  featurePermissions: [...ALL_FEATURE_PERMISSIONS],
  designation: 'Lead Practitioner (Local Mode)',
  specialty: 'Multi-Modal Assessment & Advisory',
};

interface LocalWorkspaceStore {
  members: TeamMember[];
  cvs: Record<string, TeamMemberCV>;
  emailAssignments: EmailRoleAssignment[];
  invites: ClientFormInvite[];
  assessments: ClientAssessment[];
  skills: Record<string, Partial<Record<SkillId, SkillVerificationRecord>>>;
  media: Record<string, Partial<Record<AssessmentMediaId, AssessmentMediaRecord>>>;
  reports: Record<string, LockedReportDocument>;
  logs: Record<string, AuditLogEntry[]>;
  skillVersions: Partial<Record<SkillId, SkillVersionRecord>>;
}

function emptyStore(): LocalWorkspaceStore {
  return {
    members: [LOCAL_WORKSPACE_USER],
    cvs: {},
    emailAssignments: [],
    invites: [],
    assessments: [],
    skills: {},
    media: {},
    reports: {},
    logs: {},
    skillVersions: {},
  };
}

function readStore(): LocalWorkspaceStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceStore>;
    return {
      members:
        Array.isArray(parsed.members) && parsed.members.length > 0
          ? parsed.members
          : [LOCAL_WORKSPACE_USER],
      cvs: parsed.cvs ?? {},
      emailAssignments: Array.isArray(parsed.emailAssignments) ? parsed.emailAssignments : [],
      invites: Array.isArray(parsed.invites) ? parsed.invites : [],
      assessments: Array.isArray(parsed.assessments) ? parsed.assessments : [],
      skills: parsed.skills ?? {},
      media: parsed.media ?? {},
      reports: parsed.reports ?? {},
      logs: parsed.logs ?? {},
      skillVersions: parsed.skillVersions ?? {},
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: LocalWorkspaceStore): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Gracefully skip oversized media payloads if browser localStorage quota fills up
    try {
      const compact: LocalWorkspaceStore = { ...store, media: {} };
      window.localStorage.setItem(STORE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota error
    }
  }
}

function createId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

function appendLog(
  store: LocalWorkspaceStore,
  assessmentId: string,
  action: AuditLogEntry['action'],
  actor: TeamMember,
  detail: string
): void {
  const entry: AuditLogEntry = {
    id: createId('log'),
    action,
    detail: detail.slice(0, 500),
    actorUid: actor.uid,
    actorName: actor.displayName,
    createdAt: new Date().toISOString(),
  };
  const existing = store.logs[assessmentId] ?? [];
  store.logs[assessmentId] = [entry, ...existing].slice(0, 100);
}

export class LocalBackendAdapter {
  public static getCurrentUser(): TeamMember {
    const store = readStore();
    return (
      store.members.find((m) => m.uid === LOCAL_WORKSPACE_USER.uid) ?? LOCAL_WORKSPACE_USER
    );
  }

  public static listTeamMembers(): TeamMember[] {
    return readStore().members;
  }

  public static listStaffDirectory(): StaffDirectoryEntry[] {
    return readStore()
      .members.filter((m) => m.role !== 'client')
      .map((m) => ({
        uid: m.uid,
        displayName: m.displayName,
        role: m.role as StaffRole,
        status: m.status,
        specialty: m.specialty,
        updatedAt: m.updatedAt,
      }));
  }

  public static updateTeamMemberRoleAndStatus(
    targetUid: string,
    role: TeamRole,
    status: MemberStatus
  ): void {
    const store = readStore();
    store.members = store.members.map((m) =>
      m.uid === targetUid ? { ...m, role, status, updatedAt: new Date().toISOString() } : m
    );
    writeStore(store);
  }

  public static updateMemberPermissions(
    targetUid: string,
    featurePermissions: FeaturePermission[]
  ): void {
    const store = readStore();
    store.members = store.members.map((m) =>
      m.uid === targetUid
        ? { ...m, featurePermissions, updatedAt: new Date().toISOString() }
        : m
    );
    writeStore(store);
  }

  public static listEmailAssignments(): EmailRoleAssignment[] {
    return readStore().emailAssignments;
  }

  public static assignPortalEmailAccess(params: {
    email: string;
    displayName?: string;
    role: TeamRole;
    featurePermissions?: FeaturePermission[];
    actor: TeamMember;
  }): { mode: 'activated_existing' | 'preassigned'; message: string } {
    const store = readStore();
    const normalized = params.email.trim().toLowerCase();
    const entry: EmailRoleAssignment = {
      id: normalized.replace(/[^a-z0-9_-]/g, '_').slice(0, 128),
      email: normalized,
      displayName: params.displayName?.trim() || normalized.split('@')[0],
      role: params.role,
      status: 'pending_signup',
      featurePermissions: params.featurePermissions ?? [...ALL_FEATURE_PERMISSIONS],
      assignedByUid: params.actor.uid,
      assignedByName: params.actor.displayName,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.emailAssignments = [
      entry,
      ...store.emailAssignments.filter((e) => e.id !== entry.id),
    ];
    writeStore(store);
    return {
      mode: 'preassigned',
      message: `Saved ${normalized} locally. Role will apply once sign-in is reconnected.`,
    };
  }

  public static removeEmailAssignment(emailId: string): void {
    const store = readStore();
    store.emailAssignments = store.emailAssignments.filter((e) => e.id !== emailId);
    writeStore(store);
  }

  public static getMemberCV(uid: string): TeamMemberCV | null {
    return readStore().cvs[uid] ?? null;
  }

  public static saveOwnProfileAndCV(
    uid: string,
    profile: {
      displayName: string;
      phone: string;
      designation: string;
      specialty: string;
      qualifications: string;
      bio: string;
      experienceYears: number;
      cvFileName?: string;
    },
    cvPayload?: { fileName: string; mimeType: string; summaryText: string }
  ): void {
    const store = readStore();
    store.members = store.members.map((m) =>
      m.uid === uid
        ? {
            ...m,
            displayName: profile.displayName.trim().slice(0, VOLUMETRIC_LIMITS.DISPLAY_NAME_MAX),
            phone: profile.phone.trim(),
            designation: profile.designation.trim(),
            specialty: profile.specialty.trim(),
            qualifications: profile.qualifications.trim(),
            bio: profile.bio.trim(),
            experienceYears: profile.experienceYears,
            ...(profile.cvFileName ? { cvFileName: profile.cvFileName } : {}),
            updatedAt: new Date().toISOString(),
          }
        : m
    );
    if (cvPayload) {
      store.cvs[uid] = {
        uid,
        fileName: cvPayload.fileName,
        mimeType: cvPayload.mimeType,
        summaryText: cvPayload.summaryText,
        updatedAt: new Date().toISOString(),
      };
    }
    writeStore(store);
  }

  public static listAssessments(): ClientAssessment[] {
    return readStore().assessments;
  }

  public static createClientFormInvite(
    params: { clientName?: string; clientEmail?: string; clientPhone?: string },
    actor: TeamMember
  ): ClientFormInvite {
    const store = readStore();
    const token = `inv_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const invite: ClientFormInvite = {
      token,
      ...(params.clientName?.trim() ? { clientName: params.clientName.trim() } : {}),
      ...(params.clientEmail?.trim() ? { clientEmail: params.clientEmail.trim() } : {}),
      ...(params.clientPhone?.trim() ? { clientPhone: params.clientPhone.trim() } : {}),
      status: 'active',
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      expiresAtMs: Date.now() + 10 * 60 * 1000,
      createdAt: new Date().toISOString(),
    };
    store.invites = [invite, ...store.invites].slice(0, 50);
    writeStore(store);
    return invite;
  }

  public static listRecentFormInvites(): ClientFormInvite[] {
    return readStore().invites;
  }

  public static getClientFormInvite(token: string): ClientFormInvite | null {
    return readStore().invites.find((i) => i.token === token) ?? null;
  }

  public static revokeClientFormInvite(token: string): void {
    const store = readStore();
    store.invites = store.invites.map((i) =>
      i.token === token ? { ...i, status: 'revoked' } : i
    );
    writeStore(store);
  }

  public static submitClientSelfIntake(
    input: {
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
    },
    drafts: SkillVerificationRecord[],
    actor: TeamMember,
    options?: {
      mediaAttachments?: Omit<AssessmentMediaRecord, 'uploadedAt'>[];
      inviteToken?: string;
    }
  ): { id: string; clientName: string; clientEmail: string } {
    const store = readStore();
    const id = createId('asm');
    const codeSuffix = id.slice(-6).toUpperCase();
    const record: ClientAssessment = {
      id,
      clientCode: `APW-EKS-${new Date().getFullYear()}-${codeSuffix}`,
      clientName: input.clientName.trim(),
      clientEmail: input.clientEmail.trim(),
      clientPhone: input.clientPhone.trim(),
      gender: input.gender,
      birthDate: input.birthDate,
      ...(input.anniversaryDate?.trim() ? { anniversaryDate: input.anniversaryDate.trim() } : {}),
      birthTime: input.birthTime,
      birthPlace: input.birthPlace.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      timezoneOffset: input.timezoneOffset,
      stage: 'client_submitted',
      paymentStatus: 'pending',
      onboardingVerified: false,
      ownerUid: actor.uid,
      ownerName: actor.displayName,
      assignedCounsellorUid: actor.uid,
      skillsConfirmedCount: 0,
      coreHash: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.assessments = [record, ...store.assessments];

    const skillMap: Partial<Record<SkillId, SkillVerificationRecord>> = {};
    for (const draft of drafts) {
      skillMap[draft.skillId] = { ...draft, updatedAt: new Date().toISOString() };
    }
    store.skills[id] = skillMap;

    if (options?.mediaAttachments?.length) {
      const mMap: Partial<Record<AssessmentMediaId, AssessmentMediaRecord>> = {};
      for (const m of options.mediaAttachments) {
        mMap[m.mediaId] = { ...m, uploadedAt: new Date().toISOString() };
      }
      store.media[id] = mMap;
    }

    if (options?.inviteToken) {
      store.invites = store.invites.map((i) =>
        i.token === options.inviteToken ? { ...i, status: 'submitted' } : i
      );
    }

    appendLog(
      store,
      id,
      'created',
      actor,
      `Imported/submitted client intake for ${record.clientName}.`
    );
    writeStore(store);
    return { id, clientName: record.clientName, clientEmail: record.clientEmail || '' };
  }

  public static createAssessment(
    input: {
      clientName: string;
      clientEmail?: string;
      clientPhone?: string;
      gender: 'female' | 'male' | 'other';
      birthDate: string;
      anniversaryDate?: string;
      birthTime: string;
      birthPlace: string;
      latitude: number;
      longitude: number;
      timezoneOffset: number;
    },
    actor: TeamMember
  ): ClientAssessment {
    const store = readStore();
    const id = createId('asm');
    const codeSuffix = id.slice(-6).toUpperCase();
    const record: ClientAssessment = {
      id,
      clientCode: `APW-EKS-${new Date().getFullYear()}-${codeSuffix}`,
      clientName: input.clientName.trim(),
      clientEmail: input.clientEmail?.trim() || '',
      clientPhone: input.clientPhone?.trim() || '',
      gender: input.gender,
      birthDate: input.birthDate,
      ...(input.anniversaryDate?.trim() ? { anniversaryDate: input.anniversaryDate.trim() } : {}),
      birthTime: input.birthTime,
      birthPlace: input.birthPlace.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      timezoneOffset: input.timezoneOffset,
      stage: 'intake',
      paymentStatus: 'pending',
      onboardingVerified: false,
      ownerUid: actor.uid,
      ownerName: actor.displayName,
      assignedCounsellorUid: actor.uid,
      skillsConfirmedCount: 0,
      coreHash: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.assessments = [record, ...store.assessments];
    appendLog(store, id, 'created', actor, `Created assessment dossier for ${record.clientName}.`);
    writeStore(store);
    return record;
  }

  public static verifyOnboardingAndPayment(
    assessmentId: string,
    params: {
      clientName?: string;
      clientCode: string;
      paymentStatus: PaymentStatus;
      paymentRef: string;
      onboardingVerified: boolean;
      assignedCounsellorUid: string;
      anniversaryDate?: string;
      clientPhone?: string;
      clientEmail?: string;
    },
    actor: TeamMember
  ): void {
    const store = readStore();
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            ...(params.clientName?.trim() ? { clientName: params.clientName.trim() } : {}),
            clientCode: params.clientCode.trim() || a.clientCode,
            paymentStatus: params.paymentStatus,
            paymentRef: params.paymentRef.trim(),
            onboardingVerified: params.onboardingVerified,
            assignedCounsellorUid: params.assignedCounsellorUid || a.assignedCounsellorUid,
            ...(params.anniversaryDate !== undefined
              ? { anniversaryDate: params.anniversaryDate.trim() }
              : {}),
            ...(params.clientPhone !== undefined ? { clientPhone: params.clientPhone.trim() } : {}),
            ...(params.clientEmail !== undefined ? { clientEmail: params.clientEmail.trim() } : {}),
            stage: params.onboardingVerified ? 'onboarding_verified' : a.stage,
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(
      store,
      assessmentId,
      'updated',
      actor,
      `Onboarding verified (${params.paymentStatus}) · Client ID ${params.clientCode}.`
    );
    writeStore(store);
  }

  public static saveBatchSkillDrafts(
    assessmentId: string,
    drafts: SkillVerificationRecord[],
    actor: TeamMember,
    mediaAttachments?: Omit<AssessmentMediaRecord, 'uploadedAt'>[]
  ): void {
    const store = readStore();
    const skillMap = { ...(store.skills[assessmentId] ?? {}) };
    for (const draft of drafts) {
      skillMap[draft.skillId] = { ...draft, updatedAt: new Date().toISOString() };
    }
    store.skills[assessmentId] = skillMap;

    if (mediaAttachments?.length) {
      const mMap = { ...(store.media[assessmentId] ?? {}) };
      for (const m of mediaAttachments) {
        mMap[m.mediaId] = { ...m, uploadedAt: new Date().toISOString() };
      }
      store.media[assessmentId] = mMap;
    }

    appendLog(
      store,
      assessmentId,
      'updated',
      actor,
      `Saved ${drafts.length} draft skill extraction(s).`
    );
    writeStore(store);
  }

  public static getAssessmentMedia(
    assessmentId: string
  ): Partial<Record<AssessmentMediaId, AssessmentMediaRecord>> {
    return readStore().media[assessmentId] ?? {};
  }

  public static saveAssessmentMediaItem(
    assessmentId: string,
    media: Omit<AssessmentMediaRecord, 'uploadedAt'>
  ): void {
    const store = readStore();
    const mMap = { ...(store.media[assessmentId] ?? {}) };
    mMap[media.mediaId] = { ...media, uploadedAt: new Date().toISOString() };
    store.media[assessmentId] = mMap;
    writeStore(store);
  }

  public static saveCounsellingSessionAndNotes(
    assessmentId: string,
    patch: {
      counsellingSession?: CounsellingSessionInfo;
      counsellingNotes?: string;
      reportNotes?: string;
      deliveryStatus?: DeliveryStatus;
      counsellingCompletedAt?: string;
      clientEmail?: string;
    },
    actor: TeamMember,
    auditDetail: string
  ): void {
    const store = readStore();
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            ...(patch.counsellingSession !== undefined
              ? { counsellingSession: patch.counsellingSession }
              : {}),
            ...(patch.counsellingNotes !== undefined
              ? { counsellingNotes: patch.counsellingNotes }
              : {}),
            ...(patch.reportNotes !== undefined ? { reportNotes: patch.reportNotes } : {}),
            ...(patch.deliveryStatus !== undefined ? { deliveryStatus: patch.deliveryStatus } : {}),
            ...(patch.counsellingCompletedAt !== undefined
              ? { counsellingCompletedAt: patch.counsellingCompletedAt }
              : {}),
            ...(patch.clientEmail !== undefined ? { clientEmail: patch.clientEmail } : {}),
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(store, assessmentId, 'updated', actor, auditDetail);
    writeStore(store);
  }

  public static getSkills(assessmentId: string): Record<SkillId, SkillVerificationRecord> {
    return (readStore().skills[assessmentId] ?? {}) as Record<SkillId, SkillVerificationRecord>;
  }

  public static saveSkillVerification(
    assessmentId: string,
    skill: SkillVerificationRecord,
    confirmedCountAfterSave: number,
    actor: TeamMember
  ): void {
    const store = readStore();
    const skillMap = { ...(store.skills[assessmentId] ?? {}) };
    skillMap[skill.skillId] = { ...skill, updatedAt: new Date().toISOString() };
    store.skills[assessmentId] = skillMap;
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            skillsConfirmedCount: confirmedCountAfterSave,
            stage: a.stage === 'intake' ? 'skill_verification' : a.stage,
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(
      store,
      assessmentId,
      skill.status === 'confirmed' ? 'skill_confirmed' : 'updated',
      actor,
      `Updated ${skill.skillId} verification (${skill.status}).`
    );
    writeStore(store);
  }

  public static confirmAllSkillsBatch(
    assessmentId: string,
    skills: SkillVerificationRecord[],
    actor: TeamMember,
    mediaAttachments?: Omit<AssessmentMediaRecord, 'uploadedAt'>[]
  ): void {
    const store = readStore();
    const skillMap = { ...(store.skills[assessmentId] ?? {}) };
    for (const s of skills) {
      skillMap[s.skillId] = { ...s, updatedAt: new Date().toISOString() };
    }
    store.skills[assessmentId] = skillMap;

    if (mediaAttachments?.length) {
      const mMap = { ...(store.media[assessmentId] ?? {}) };
      for (const m of mediaAttachments) {
        mMap[m.mediaId] = { ...m, uploadedAt: new Date().toISOString() };
      }
      store.media[assessmentId] = mMap;
    }

    const confirmedCount = Object.values(skillMap).filter(
      (s) => s && s.status === 'confirmed'
    ).length;
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            skillsConfirmedCount: confirmedCount,
            stage: 'skill_verification',
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(store, assessmentId, 'skill_confirmed', actor, 'Confirmed all skill modalities.');
    writeStore(store);
  }

  public static getLockedReport(assessmentId: string): LockedReportDocument | null {
    return readStore().reports[assessmentId] ?? null;
  }

  public static saveLockedReport(
    assessmentId: string,
    report: Omit<LockedReportDocument, 'createdAt' | 'updatedAt'>,
    _isExistingReport: boolean,
    actor: TeamMember
  ): void {
    const store = readStore();
    const existing = store.reports[assessmentId];
    store.reports[assessmentId] = {
      ...report,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            stage: 'core_locked',
            coreHash: report.integrityHash,
            reportGeneratedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(store, assessmentId, 'core_locked', actor, 'Locked deterministic core report.');
    writeStore(store);
  }

  public static finalizeReport(
    assessmentId: string,
    phrasing: LockedReportDocument['phrasing'],
    actor: TeamMember
  ): void {
    const store = readStore();
    const existing = store.reports[assessmentId];
    if (existing) {
      store.reports[assessmentId] = {
        ...existing,
        phrasing,
        status: 'finalized',
        updatedAt: new Date().toISOString(),
      };
    }
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            stage: 'finalized',
            deliveryStatus: a.deliveryStatus || 'not_sent',
            reportGeneratedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(store, assessmentId, 'report_finalized', actor, 'Finalized client advisory report.');
    writeStore(store);
  }

  public static listSkillVersions(): Partial<Record<SkillId, SkillVersionRecord>> {
    return readStore().skillVersions;
  }

  public static saveSkillVersion(
    skillDef: Omit<SkillVersionRecord, 'updatedAt' | 'updatedByUid' | 'updatedByName'>,
    actor: TeamMember
  ): void {
    const store = readStore();
    store.skillVersions[skillDef.id] = {
      ...skillDef,
      updatedByUid: actor.uid,
      updatedByName: actor.displayName,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
  }

  public static listAuditLogs(assessmentId: string): AuditLogEntry[] {
    return readStore().logs[assessmentId] ?? [];
  }

  public static updateAssessmentMeta(
    assessmentId: string,
    patch: {
      department?: string;
      tags?: string[];
      actionPlan?: CounsellingActionItem[];
    },
    actor: TeamMember,
    auditDetail?: string
  ): void {
    const store = readStore();
    const parts: string[] = [];
    if (patch.department !== undefined) {
      parts.push(`department → "${patch.department.trim() || 'Auto'}"`);
    }
    if (patch.tags !== undefined) {
      parts.push(`tags → [${patch.tags.join(', ')}]`);
    }
    if (patch.actionPlan !== undefined) {
      const done = patch.actionPlan.filter((i) => i.completed).length;
      parts.push(`action plan (${done}/${patch.actionPlan.length} done)`);
    }

    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            ...(patch.department !== undefined
              ? { department: patch.department.trim() || undefined }
              : {}),
            ...(patch.tags !== undefined
              ? {
                  tags: Array.from(
                    new Set(patch.tags.map((t) => t.trim()).filter(Boolean))
                  ).slice(0, 12),
                }
              : {}),
            ...(patch.actionPlan !== undefined ? { actionPlan: patch.actionPlan } : {}),
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    appendLog(
      store,
      assessmentId,
      'updated',
      actor,
      auditDetail || `Updated ${parts.join(' · ') || 'dossier details'}.`
    );
    writeStore(store);
  }

  public static getWorkspaceStats(): {
    assessments: number;
    reports: number;
    skills: number;
    logs: number;
  } {
    const store = readStore();
    const logCount = Object.values(store.logs).reduce((sum, list) => sum + list.length, 0);
    return {
      assessments: store.assessments.length,
      reports: Object.keys(store.reports).length,
      skills: Object.keys(store.skills).length,
      logs: logCount,
    };
  }

  public static exportWorkspaceBackup(): {
    format: 'ekasa_workspace_backup_v1';
    exportedAtIso: string;
    workspace: LocalWorkspaceStore;
    branding: unknown;
    sheetConfig: unknown;
    rowExtractionMap: unknown;
  } {
    let branding: unknown = null;
    let sheetConfig: unknown = null;
    let rowExtractionMap: unknown = null;
    try {
      const b = window.localStorage.getItem('ekasa_practice_branding_v1');
      branding = b ? JSON.parse(b) : null;
      const s = window.localStorage.getItem('ekasa_google_sheet_sync_config_v2');
      sheetConfig = s ? JSON.parse(s) : null;
      const r = window.localStorage.getItem('ekasa_sheet_row_extraction_status_v1');
      rowExtractionMap = r ? JSON.parse(r) : null;
    } catch {
      // Ignore parse errors on auxiliary preferences
    }
    return {
      format: 'ekasa_workspace_backup_v1',
      exportedAtIso: new Date().toISOString(),
      workspace: readStore(),
      branding,
      sheetConfig,
      rowExtractionMap,
    };
  }

  public static importWorkspaceBackup(
    payload: unknown,
    mode: 'merge' | 'replace'
  ): { assessmentsImported: number; reportsImported: number } {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup file: expected a JSON object.');
    }
    const obj = payload as {
      format?: string;
      workspace?: Partial<LocalWorkspaceStore>;
      branding?: unknown;
      sheetConfig?: unknown;
      rowExtractionMap?: unknown;
    };
    const incoming = obj.workspace;
    if (!incoming || !Array.isArray(incoming.assessments)) {
      throw new Error('Invalid backup file: missing workspace assessments array.');
    }

    const sanitizedIncoming: LocalWorkspaceStore = {
      members:
        Array.isArray(incoming.members) && incoming.members.length > 0
          ? incoming.members
          : [LOCAL_WORKSPACE_USER],
      cvs: incoming.cvs ?? {},
      emailAssignments: Array.isArray(incoming.emailAssignments) ? incoming.emailAssignments : [],
      invites: Array.isArray(incoming.invites) ? incoming.invites : [],
      assessments: incoming.assessments,
      skills: incoming.skills ?? {},
      media: incoming.media ?? {},
      reports: incoming.reports ?? {},
      logs: incoming.logs ?? {},
      skillVersions: incoming.skillVersions ?? {},
    };

    if (mode === 'replace') {
      writeStore(sanitizedIncoming);
    } else {
      const current = readStore();
      const assessmentMap = new Map<string, ClientAssessment>();
      for (const a of current.assessments) assessmentMap.set(a.id, a);
      for (const a of sanitizedIncoming.assessments) assessmentMap.set(a.id, a);

      const merged: LocalWorkspaceStore = {
        members: current.members.length > 0 ? current.members : sanitizedIncoming.members,
        cvs: { ...current.cvs, ...sanitizedIncoming.cvs },
        emailAssignments: sanitizedIncoming.emailAssignments.length
          ? sanitizedIncoming.emailAssignments
          : current.emailAssignments,
        invites: [
          ...sanitizedIncoming.invites,
          ...current.invites.filter(
            (ci) => !sanitizedIncoming.invites.some((ii) => ii.token === ci.token)
          ),
        ].slice(0, 100),
        assessments: Array.from(assessmentMap.values()),
        skills: { ...current.skills, ...sanitizedIncoming.skills },
        media: { ...current.media, ...sanitizedIncoming.media },
        reports: { ...current.reports, ...sanitizedIncoming.reports },
        logs: { ...current.logs, ...sanitizedIncoming.logs },
        skillVersions: { ...current.skillVersions, ...sanitizedIncoming.skillVersions },
      };
      writeStore(merged);
    }

    try {
      if (obj.branding) {
        window.localStorage.setItem('ekasa_practice_branding_v1', JSON.stringify(obj.branding));
        window.dispatchEvent(new Event('ekasa-branding-updated'));
      }
      if (obj.sheetConfig) {
        window.localStorage.setItem(
          'ekasa_google_sheet_sync_config_v2',
          JSON.stringify(obj.sheetConfig)
        );
      }
      if (obj.rowExtractionMap) {
        window.localStorage.setItem(
          'ekasa_sheet_row_extraction_status_v1',
          JSON.stringify(obj.rowExtractionMap)
        );
      }
    } catch {
      // Non-fatal auxiliary restore warning
    }

    return {
      assessmentsImported: sanitizedIncoming.assessments.length,
      reportsImported: Object.keys(sanitizedIncoming.reports).length,
    };
  }
}

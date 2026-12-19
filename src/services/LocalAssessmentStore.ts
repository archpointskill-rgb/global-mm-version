import {
  VOLUMETRIC_LIMITS,
  type AssessmentStage,
  type AuditLogEntry,
  type ClientAssessment,
  type LockedReportDocument,
  type SkillId,
  type SkillVerificationRecord,
  type TeamMember,
} from '../types/ekasa';

const STORAGE_KEY = 'ekasa_global_practice_store_v1';

interface LocalStorePayload {
  assessments: ClientAssessment[];
  skillsByAssessment: Record<string, Partial<Record<SkillId, SkillVerificationRecord>>>;
  reportsByAssessment: Record<string, LockedReportDocument>;
  logsByAssessment: Record<string, AuditLogEntry[]>;
}

export const LOCAL_DEFAULT_PRACTITIONER: TeamMember = {
  uid: 'local_practitioner',
  displayName: 'Practice Counsellor',
  email: 'local@ekasaglobal.practice',
  role: 'super_admin',
  status: 'active',
  specialty: 'Lead Assessment Counsellor',
};

function createSafeId(prefix: string): string {
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${Date.now()}_${random}`;
}

function readStore(): LocalStorePayload {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        assessments: [],
        skillsByAssessment: {},
        reportsByAssessment: {},
        logsByAssessment: {},
      };
    }
    return JSON.parse(raw) as LocalStorePayload;
  } catch {
    return {
      assessments: [],
      skillsByAssessment: {},
      reportsByAssessment: {},
      logsByAssessment: {},
    };
  }
}

function writeStore(payload: LocalStorePayload): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export class LocalAssessmentStore {
  public static listAssessments(): ClientAssessment[] {
    return readStore().assessments;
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
    const id = createSafeId('asm');
    const codeSuffix = id.slice(-6).toUpperCase();
    const clientCode = `APW-EKS-${new Date().getFullYear()}-${codeSuffix}`.slice(
      0,
      VOLUMETRIC_LIMITS.CLIENT_CODE_MAX
    );

    const record: ClientAssessment = {
      id,
      clientCode,
      clientName: input.clientName.trim().slice(0, VOLUMETRIC_LIMITS.CLIENT_NAME_MAX),
      ...(input.clientEmail?.trim()
        ? { clientEmail: input.clientEmail.trim().slice(0, VOLUMETRIC_LIMITS.CLIENT_EMAIL_MAX) }
        : {}),
      ...(input.clientPhone?.trim()
        ? { clientPhone: input.clientPhone.trim().slice(0, VOLUMETRIC_LIMITS.CLIENT_PHONE_MAX) }
        : {}),
      gender: input.gender,
      birthDate: input.birthDate,
      ...(input.anniversaryDate?.trim() ? { anniversaryDate: input.anniversaryDate.trim() } : {}),
      birthTime: input.birthTime,
      birthPlace: input.birthPlace.trim().slice(0, VOLUMETRIC_LIMITS.BIRTH_PLACE_MAX),
      latitude: Number(input.latitude),
      longitude: Number(input.longitude),
      timezoneOffset: Number(input.timezoneOffset),
      stage: 'onboarding_verified',
      paymentStatus: 'verified',
      onboardingVerified: true,
      deliveryStatus: 'not_sent',
      ownerUid: actor.uid,
      ownerName: actor.displayName,
      assignedCounsellorUid: actor.uid,
      skillsConfirmedCount: 0,
      coreHash: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    store.assessments = [record, ...store.assessments];
    store.logsByAssessment[id] = [
      {
        id: createSafeId('log'),
        action: 'ASSESSMENT_CREATED',
        detail: `Created dossier ${clientCode} for ${record.clientName}`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
    ];
    writeStore(store);
    return record;
  }

  public static saveBatchSkillDrafts(
    assessmentId: string,
    drafts: SkillVerificationRecord[],
    actor: TeamMember
  ): void {
    const store = readStore();
    const existingSkills = store.skillsByAssessment[assessmentId] || {};
    const nextSkills = { ...existingSkills };
    for (const skill of drafts) {
      nextSkills[skill.skillId] = {
        ...skill,
        confirmedByUid: '',
        confirmedByName: '',
        updatedAt: new Date().toISOString(),
      };
    }
    store.skillsByAssessment[assessmentId] = nextSkills;
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? { ...a, stage: 'skill_verification', updatedAt: new Date().toISOString() }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: 'BATCH_INPUTS_PROCESSED',
        detail: `Batch M1–M9 pipeline processed ${drafts.length} modules into draft review`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static updateDeliveryStatus(
    assessmentId: string,
    deliveryStatus: 'not_sent' | 'emailed' | 'counselled',
    clientEmail: string,
    actor: TeamMember
  ): void {
    const store = readStore();
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            deliveryStatus,
            ...(clientEmail.trim()
              ? { clientEmail: clientEmail.trim().slice(0, VOLUMETRIC_LIMITS.CLIENT_EMAIL_MAX) }
              : {}),
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: 'DELIVERY_STATUS_UPDATED',
        detail: `Marked report delivery as ${deliveryStatus}`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static updateAssessmentIntake(
    assessmentId: string,
    updates: {
      clientName: string;
      gender: 'female' | 'male' | 'other';
      birthDate: string;
      birthTime: string;
      birthPlace: string;
      latitude: number;
      longitude: number;
      timezoneOffset: number;
      stage: Extract<AssessmentStage, 'intake' | 'skill_verification'>;
    },
    actor: TeamMember
  ): void {
    const store = readStore();
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            ...updates,
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: 'INTAKE_UPDATED',
        detail: `Updated birth coordinates and moved stage to ${updates.stage}`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static getSkills(assessmentId: string): Partial<Record<SkillId, SkillVerificationRecord>> {
    return readStore().skillsByAssessment[assessmentId] || {};
  }

  public static saveSkillVerification(
    assessmentId: string,
    skill: SkillVerificationRecord,
    confirmedCountAfterSave: number,
    actor: TeamMember
  ): void {
    const store = readStore();
    const isConfirmed = skill.status === 'confirmed';
    const existingSkills = store.skillsByAssessment[assessmentId] || {};
    store.skillsByAssessment[assessmentId] = {
      ...existingSkills,
      [skill.skillId]: {
        ...skill,
        confirmedByUid: isConfirmed ? actor.uid : '',
        confirmedByName: isConfirmed ? actor.displayName : '',
        updatedAt: new Date().toISOString(),
      },
    };
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            skillsConfirmedCount: confirmedCountAfterSave,
            stage: 'skill_verification',
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: isConfirmed ? 'SKILL_CONFIRMED' : 'SKILL_DRAFT_SAVED',
        detail: `${skill.skillId.toUpperCase()} module marked ${skill.status}`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static getLockedReport(assessmentId: string): LockedReportDocument | null {
    return readStore().reportsByAssessment[assessmentId] || null;
  }

  public static saveLockedReport(
    assessmentId: string,
    report: Omit<LockedReportDocument, 'createdAt' | 'updatedAt'>,
    actor: TeamMember
  ): void {
    const store = readStore();
    const existing = store.reportsByAssessment[assessmentId];
    store.reportsByAssessment[assessmentId] = {
      ...report,
      lockedByUid: actor.uid,
      lockedByName: actor.displayName,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.assessments = store.assessments.map((a) =>
      a.id === assessmentId
        ? {
            ...a,
            coreHash: report.integrityHash,
            stage: 'core_locked',
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: 'CORE_LOCKED',
        detail: `Locked deterministic core (${report.coreData.birdCombinationLabel}) hash ${report.integrityHash.slice(0, 12)}`,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static finalizeReport(
    assessmentId: string,
    phrasing: LockedReportDocument['phrasing'],
    actor: TeamMember
  ): void {
    const store = readStore();
    const existing = store.reportsByAssessment[assessmentId];
    if (existing) {
      store.reportsByAssessment[assessmentId] = {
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
            updatedAt: new Date().toISOString(),
          }
        : a
    );
    store.logsByAssessment[assessmentId] = [
      {
        id: createSafeId('log'),
        action: 'REPORT_FINALIZED',
        detail: 'Counsellor approved phrased narrative and finalized report.',
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: new Date().toISOString(),
      },
      ...(store.logsByAssessment[assessmentId] || []),
    ];
    writeStore(store);
  }

  public static listAuditLogs(assessmentId: string): AuditLogEntry[] {
    return readStore().logsByAssessment[assessmentId] || [];
  }
}

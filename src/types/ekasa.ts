export type BirdType = 'Eagle' | 'Owl' | 'Dove' | 'Peacock';

export type AssessmentStage =
  | 'client_submitted'
  | 'onboarding_verified'
  | 'intake'
  | 'skill_verification'
  | 'core_locked'
  | 'finalized';

export type SkillId =
  | 'face'
  | 'palm'
  | 'handwriting'
  | 'astrology'
  | 'voice'
  | 'chakra';

export type SkillStatus = 'pending' | 'draft' | 'confirmed';

export type TeamRole =
  | 'super_admin'
  | 'admin'
  | 'employee'
  | 'it_processor'
  | 'counsellor'
  | 'client';

export type StaffRole = Exclude<TeamRole, 'client'>;
export type MemberStatus = 'pending' | 'active' | 'suspended';
export type PaymentStatus = 'pending' | 'paid' | 'verified';
export type DeliveryStatus = 'not_sent' | 'emailed' | 'counselled';

export type FeaturePermission =
  | 'onboarding_desk'
  | 'batch_upload'
  | 'it_workbench'
  | 'counselling_portal'
  | 'report_export_delivery'
  | 'notifications_birthdays'
  | 'skills_zip_editor'
  | 'team_admin_panel'
  | 'client_portal_access';

export interface FeaturePermissionDescriptor {
  key: FeaturePermission;
  label: string;
  description: string;
  moduleGroup: 'Onboarding' | 'Processing' | 'Counselling' | 'Governance';
}

export const FEATURE_PERMISSION_CATALOG: FeaturePermissionDescriptor[] = [
  {
    key: 'onboarding_desk',
    label: 'Onboarding & Payment Verification Desk',
    description: 'Review new client registrations, issue Client IDs, verify payments, and assign counsellors.',
    moduleGroup: 'Onboarding',
  },
  {
    key: 'batch_upload',
    label: 'Upload All Inputs (Batch Intake)',
    description: 'Upload all client birth, face, palm, handwriting, voice, and Genius Insights files in one step.',
    moduleGroup: 'Onboarding',
  },
  {
    key: 'it_workbench',
    label: 'IT Workbench & Report Generation',
    description: 'Access IT client dossiers, verify M2–M9 tests, compile deterministic skill synthesis, and generate EKASA Global Reports.',
    moduleGroup: 'Processing',
  },
  {
    key: 'skills_zip_editor',
    label: 'Skills Studio & ZIP Rulebook Upgrade',
    description: 'Edit skill rulebook prompts, bump versions, and upload enhanced .ZIP skill bundles.',
    moduleGroup: 'Processing',
  },
  {
    key: 'counselling_portal',
    label: 'Counselling Portal & Google Meet',
    description: 'View finalized client reports, schedule Google Meet sessions, record counselling notes, and mark done.',
    moduleGroup: 'Counselling',
  },
  {
    key: 'report_export_delivery',
    label: 'A4 Report Export, Canva Bundle & Email Share',
    description: 'Export A4 PDF/HTML reports, copy Canva/Antigravity design bundles, and email reports to clients.',
    moduleGroup: 'Counselling',
  },
  {
    key: 'notifications_birthdays',
    label: 'Alerts, Schedule & Birthday/Anniversary Center',
    description: 'View client birthday & anniversary reminders with pre-written wishes and upcoming Meet schedules.',
    moduleGroup: 'Counselling',
  },
  {
    key: 'team_admin_panel',
    label: 'Admin Team & Role Governance Portal',
    description: 'Manage team member approvals, inspect staff CVs, and review dossier audit trails.',
    moduleGroup: 'Governance',
  },
  {
    key: 'client_portal_access',
    label: 'Client Self-Registration Portal',
    description: 'Access or preview the isolated Client Self-Onboarding & Intake portal.',
    moduleGroup: 'Governance',
  },
];

export const ALL_FEATURE_PERMISSIONS: FeaturePermission[] = FEATURE_PERMISSION_CATALOG.map(
  (item) => item.key
);

export const DEFAULT_ROLE_PERMISSIONS: Record<TeamRole, FeaturePermission[]> = {
  super_admin: ALL_FEATURE_PERMISSIONS,
  admin: [
    'onboarding_desk',
    'batch_upload',
    'it_workbench',
    'counselling_portal',
    'report_export_delivery',
    'notifications_birthdays',
    'skills_zip_editor',
    'team_admin_panel',
  ],
  employee: ['onboarding_desk', 'batch_upload', 'notifications_birthdays'],
  it_processor: [
    'batch_upload',
    'it_workbench',
    'report_export_delivery',
    'notifications_birthdays',
    'skills_zip_editor',
  ],
  counsellor: ['counselling_portal', 'report_export_delivery', 'notifications_birthdays'],
  client: ['client_portal_access'],
};

export function getEffectivePermissions(
  member: TeamMember | null | undefined
): Set<FeaturePermission> {
  if (!member) return new Set<FeaturePermission>();
  if (member.role === 'super_admin') {
    return new Set<FeaturePermission>(ALL_FEATURE_PERMISSIONS);
  }
  if (Array.isArray(member.featurePermissions)) {
    return new Set<FeaturePermission>(member.featurePermissions);
  }
  return new Set<FeaturePermission>(DEFAULT_ROLE_PERMISSIONS[member.role] || []);
}

export const VOLUMETRIC_LIMITS = {
  CLIENT_CODE_MAX: 32,
  CLIENT_NAME_MAX: 100,
  CLIENT_EMAIL_MAX: 180,
  CLIENT_PHONE_MAX: 30,
  BIRTH_PLACE_MAX: 120,
  PAYMENT_REF_MAX: 120,
  VERIFIED_NOTES_MAX: 2000,
  DISPLAY_NAME_MAX: 100,
  SPECIALTY_MAX: 120,
  DESIGNATION_MAX: 120,
  QUALIFICATIONS_MAX: 300,
  BIO_MAX: 1000,
  CV_FILE_NAME_MAX: 160,
  CV_SUMMARY_MAX: 12000,
  AUDIT_DETAIL_MAX: 500,
  REPORT_NOTES_MAX: 4000,
} as const;

export interface ModuleSpec {
  code: 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7' | 'M8' | 'M9';
  name: string;
  scope: string;
  skillMapping: SkillId | 'intake';
}

export const EKASA_MODULES_M1_TO_M9: ModuleSpec[] = [
  { code: 'M1', name: 'Client Data Processing', scope: 'Registration, onboarding, payment verification & client ID', skillMapping: 'intake' },
  { code: 'M2', name: 'DOB Analysis', scope: 'Birth & Life Path numerology, strengths, lucky attributes', skillMapping: 'astrology' },
  { code: 'M3', name: 'POB Analysis', scope: 'Automatic geocoding, timezone offset & sidereal meridian', skillMapping: 'astrology' },
  { code: 'M4', name: 'TOB Analysis', scope: 'Local Sidereal Time Ascendant & planetary degrees', skillMapping: 'astrology' },
  { code: 'M5', name: 'Horoscope & Dasha Model', scope: '0–80 year Vimshottari Dasha timeline synthesis', skillMapping: 'astrology' },
  { code: 'M6', name: 'Face Physiognomy', scope: 'Mianxiang Upper/Middle/Lower zone classification', skillMapping: 'face' },
  { code: 'M7', name: 'Palm Chiromancy', scope: 'Hand element, 4 major lines, and planetary mounts', skillMapping: 'palm' },
  { code: 'M8', name: 'Handwriting Graphology', scope: '7-feature extraction merged into cohesive narrative', skillMapping: 'handwriting' },
  { code: 'M9', name: 'Voice & Genius Insights Chakra', scope: 'Voice acoustic extraction & Genius Insights Chakra matrix', skillMapping: 'voice' },
];

export interface TeamMember {
  uid: string;
  displayName: string;
  email: string;
  role: TeamRole;
  status: MemberStatus;
  featurePermissions?: FeaturePermission[];
  specialty?: string;
  phone?: string;
  designation?: string;
  qualifications?: string;
  bio?: string;
  experienceYears?: number;
  cvFileName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamMemberCV {
  uid: string;
  fileName: string;
  mimeType?: string;
  summaryText: string;
  updatedAt?: unknown;
}

export interface StaffDirectoryEntry {
  uid: string;
  displayName: string;
  role: StaffRole;
  status: MemberStatus;
  specialty?: string;
  updatedAt?: unknown;
}

export interface EmailRoleAssignment {
  id: string;
  email: string;
  displayName?: string;
  role: TeamRole;
  status: 'pending_signup' | 'claimed';
  featurePermissions?: FeaturePermission[];
  assignedByUid: string;
  assignedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CounsellingSessionInfo {
  title: string;
  scheduledStartIso: string;
  scheduledEndIso: string;
  meetLink: string;
  calendarEventId?: string;
  scheduledByUid: string;
  scheduledByName: string;
  status: 'scheduled' | 'completed';
}

export interface CounsellingActionItem {
  id: string;
  title: string;
  dueDate?: string;
  completed: boolean;
}

export interface ClientAssessment {
  id: string;
  clientCode: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  gender: 'female' | 'male' | 'other';
  birthDate: string; // YYYY-MM-DD
  anniversaryDate?: string; // YYYY-MM-DD
  birthTime: string; // HH:MM
  birthPlace: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  stage: AssessmentStage;
  department?: string;
  tags?: string[];
  actionPlan?: CounsellingActionItem[];
  paymentStatus?: PaymentStatus;
  paymentRef?: string;
  onboardingVerified?: boolean;
  deliveryStatus?: DeliveryStatus;
  ownerUid: string;
  ownerName: string;
  assignedCounsellorUid: string;
  skillsConfirmedCount: number;
  coreHash: string;
  reportNotes?: string;
  counsellingNotes?: string;
  counsellingSession?: CounsellingSessionInfo;
  counsellingCompletedAt?: string;
  reportGeneratedAt?: string;
  inviteToken?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssessmentMediaId =
  | 'face'
  | 'palm_front'
  | 'palm_secondary'
  | 'handwriting'
  | 'genius_insights';

export interface AssessmentMediaRecord {
  mediaId: AssessmentMediaId;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt?: unknown;
}

export interface ClientFormInvite {
  token: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  status: 'active' | 'submitted' | 'revoked';
  createdByUid: string;
  createdByName: string;
  expiresAtMs: number;
  createdAt?: unknown;
  expiresAt?: unknown;
  submittedAssessmentId?: string;
  submittedByUid?: string;
  submittedAt?: unknown;
}

export interface FaceReadingData {
  upperZone: 'broad_expansive' | 'balanced_smooth' | 'compact_focused';
  middleZone: 'prominent_cheekbones' | 'harmonious_bridge' | 'refined_delicate';
  lowerZone: 'strong_jawline' | 'rounded_empathetic' | 'tapered_expressive';
  eyeExpression: 'calm_receptive' | 'piercing_analytical' | 'warm_radiant' | 'steady_observant';
  foreheadClarity: 'clear_open' | 'lined_contemplative' | 'high_imaginative';
  constitutionalType?: 'Mental' | 'Motive' | 'Vital';
  facialProfile?: 'Convex' | 'Concave' | 'Plain';
  noseType?: 'Roman' | 'Greek' | 'Straight' | 'Broad' | 'Snub';
  primaryTemperamentSignal: BirdType;
  ambiguityFlag?: string;
}

export interface PalmReadingData {
  handElement: 'Earth' | 'Air' | 'Fire' | 'Water';
  heartLine: 'deep_curved_warm' | 'straight_measured' | 'chained_sensitive';
  headLine: 'long_sloping_creative' | 'straight_practical' | 'forked_versatile';
  lifeLine: 'wide_sweeping_vital' | 'close_steady_cautious' | 'chained_adaptive';
  fateLine: 'clear_anchored' | 'branching_multi_path' | 'subtle_self_directed';
  dominantMount: 'Jupiter' | 'Saturn' | 'Apollo' | 'Mercury' | 'Venus' | 'Luna';
  cheiroHandType?: 'Elementary' | 'Square' | 'Spatulate' | 'Philosophic' | 'Conic' | 'Psychic' | 'Mixed';
  handedness?: 'Right-Handed' | 'Left-Handed';
  handComparison?: 'Consistent' | 'Moderate_Change' | 'Marked_Divergence';
  primaryTemperamentSignal: BirdType;
  ambiguityFlag?: string;
}

export interface HandwritingData {
  topMargin: 'narrow' | 'balanced' | 'wide';
  penPressure: 'light' | 'medium' | 'heavy';
  baselineAngle: 'ascending' | 'level' | 'descending';
  letterSize: 'small' | 'medium' | 'large';
  lineSpacing: 'tight' | 'balanced' | 'wide';
  wordSpacing: 'close' | 'balanced' | 'wide';
  slantAngle: 'left_reclined' | 'vertical' | 'right_inclined';
  dominantZone?: 'Upper' | 'Middle' | 'Lower' | 'Balanced';
  connectiveForm?: 'Garlands' | 'Arcades' | 'Angles' | 'Threads' | 'Mixed';
  writingRhythm?: 'Spontaneous_Rhythmic' | 'Controlled_Steady' | 'Rigid_Restrained';
  graphologyTraits: string[];
  primaryTemperamentSignal: BirdType;
  ambiguityFlag?: string;
}

export interface DashaPeriod {
  planet: string;
  startAge: number;
  endAge: number;
  startYear: number;
  endYear: number;
  theme: string;
  focusGuidance: string;
}

export interface NumerologyProfile {
  birthNumber: number;
  lifePathNumber: number;
  strengths: string[];
  challenges: string[];
  luckyNumbers: number[];
  luckyAlphabets: string[];
  luckyColors: string[];
  luckyDays: string[];
  coreArchetype: string;
}

export interface AstrologyData {
  sunSign: string;
  moonSign: string;
  ascendantSign: string;
  nakshatra: string;
  nakshatraPada: number;
  planetaryPositions: Array<{
    body: string;
    sign: string;
    degree: number;
  }>;
  dashaTimeline: DashaPeriod[];
  numerology: NumerologyProfile;
  primaryTemperamentSignal: BirdType;
}

export interface VoiceAcousticData {
  durationSeconds: number;
  pitchHzMean: number;
  pitchHzStd: number;
  pitchHzMin: number;
  pitchHzMax: number;
  energyRms: number;
  pauseRatio: number;
  onsetRatePerSec: number;
  spectralCentroidHz: number;
  vocalProfileLabel: string;
  primaryTemperamentSignal: BirdType;
  geniusInsightsFileName?: string;
}

export interface ChakraData {
  provided: boolean;
  notes: string;
  sourceFileName?: string;
  centers?: Array<{
    name: string;
    balanceScore: number;
    state: 'Balanced' | 'Overactive' | 'Underactive';
  }>;
}

export interface SkillVerificationRecord<T = Record<string, unknown>> {
  skillId: SkillId;
  status: SkillStatus;
  structuredData: T;
  verifiedNotes: string;
  confirmedByUid: string;
  confirmedByName: string;
  updatedAt?: unknown;
}

export interface SkillVersionRecord {
  id: SkillId;
  title: string;
  methodology: string;
  version: string;
  sourceFramework: string;
  mandatoryChecks: string[];
  outputContract: string[];
  markdownRulebook: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt?: unknown;
}

export interface LeadershipBreakdown {
  relationshipOriented: number;
  conceptDriven: number;
  taskOriented: number;
  objectDriven: number;
}

export interface IaceqScores {
  iq: number;
  aq: number;
  cq: number;
  eq: number;
}

export interface BrainDominanceSkillContribution {
  skill: string;
  leftPct: number;
  rightPct: number;
  observedCue: string;
}

export interface BrainDominanceProfile {
  leftBrainPct: number;
  rightBrainPct: number;
  dominantHemisphere: 'Left-Brain Dominant' | 'Right-Brain Dominant' | 'Whole-Brain Balanced';
  primaryQuadrant: string;
  secondaryQuadrant: string;
  quadrants: {
    analyticalLeft: number;
    sequentialLeft: number;
    conceptualRight: number;
    relationalRight: number;
  };
  skillContributions?: BrainDominanceSkillContribution[];
  skillBasis?: string;
}

export interface VakLearningProfile {
  visualPct: number;
  auditoryPct: number;
  kinestheticPct: number;
  primaryModality: 'Visual' | 'Auditory' | 'Kinesthetic';
  secondaryModality: 'Visual' | 'Auditory' | 'Kinesthetic';
  simultaneousProfileLabel: string;
  skillBasis: string;
}

export type LearnerPatternType =
  | 'Cognitive Learner'
  | 'Affective Learner'
  | 'Reflective Learner'
  | 'Integrative Learner';

export interface LearnerPatternProfile {
  primaryPattern: LearnerPatternType;
  secondaryPattern: LearnerPatternType;
  scores: {
    cognitive: number;
    affective: number;
    reflective: number;
    integrative: number;
  };
  skillBasis: string;
}

export interface LockedCoreData {
  engineVersion: string;
  calculatedAtIso: string;
  innerBird: BirdType;
  outerBird: BirdType;
  birdCombinationLabel: string;
  personalityTraits: string[];
  leadership: LeadershipBreakdown;
  brainDominance?: BrainDominanceProfile;
  vak?: VakLearningProfile;
  learnerPattern?: LearnerPatternProfile;
  iaceq: IaceqScores;
  dashaTimeline: DashaPeriod[];
  numerology: NumerologyProfile;
  hobbySkills: string[];
  careerDomains: Array<{
    domain: string;
    alignmentScore: number;
    skillBasis: string;
  }>;
  handwritingSignalSummary: {
    traits: string[];
    pressureStyle: string;
    socialSpacing: string;
    emotionalOrientation: string;
  };
  astrologySummary: {
    sunSign: string;
    moonSign: string;
    ascendantSign: string;
    nakshatra: string;
  };
  voiceSummary: {
    vocalProfileLabel: string;
    pitchHzMean: number;
    pauseRatio: number;
    onsetRatePerSec: number;
  };
  faceSummary?: string;
  palmSummary?: string;
  appliedSkillVersions?: Record<SkillId, string>;
  chakraProvided: boolean;
  chakraCenters?: ChakraData['centers'];
}

export interface PhrasedReportSections {
  leadershipSummary: string;
  brainDominanceSummary?: string;
  vakSummary?: string;
  learnerPatternSummary?: string;
  iaceqExplanations: {
    iq: string;
    aq: string;
    cq: string;
    eq: string;
  };
  numerologyBehavior: string;
  handwritingParagraph: string;
  careerRationales: Array<{
    domain: string;
    rationale: string;
  }>;
  chakraNarrative: string;
  phrasedAtIso: string;
  modelUsed: string;
  phrasingMode?: 'ai_hybrid' | 'deterministic' | 'edited';
}

export interface LockedReportDocument {
  reportId: 'current';
  status: 'core_locked' | 'finalized';
  integrityHash: string;
  coreData: LockedCoreData;
  phrasing: PhrasedReportSections;
  lockedByUid: string;
  lockedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id?: string;
  action: string;
  detail: string;
  actorUid: string;
  actorName: string;
  createdAt?: unknown;
}

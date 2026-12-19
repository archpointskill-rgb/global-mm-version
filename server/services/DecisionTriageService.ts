import { GoogleGenAI } from '@google/genai';

const DECISION_MODEL = 'gemini-decision-2';

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable calibrated scoring and routing.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripDataUrlPrefix(input: string, fallbackMime: string): {
  data: string;
  mimeType: string;
} {
  const trimmed = input.trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { mimeType: match[1].trim(), data: match[2].trim() };
  }
  return { mimeType: fallbackMime || 'image/jpeg', data: trimmed };
}

export interface DecisionTriageRequest {
  dossier?: Record<string, unknown>;
  notes?: string;
  attachmentBase64?: string;
  attachmentMimeType?: string;
}

export interface DecisionTriageResult {
  model: string;
  evaluatedAtIso: string;
  intakeComplete: {
    probability: number;
    confidence: number;
    verdict: boolean;
  };
  priorityFollowup: {
    probability: number;
    confidence: number;
    verdict: boolean;
  };
  recommendedDepartment: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  routingStage: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  readinessScore: {
    score: number;
    maxScore: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
  complexityScore: {
    score: number;
    maxScore: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
}

const DEPARTMENT_LABELS: Record<string, string> = {
  executive_advisory: 'Executive Advisory',
  career_counselling: 'Career Counselling',
  wellness_holistic: 'Holistic Wellness',
  operations_review: 'Operations Review',
  other: 'General / Other',
};

const ROUTING_LABELS: Record<string, string> = {
  ready_for_processing: 'Ready for IT Processing',
  needs_onboarding_followup: 'Needs Onboarding Follow-up',
  counsellor_review: 'Route to Counsellor Review',
  other: 'Manual Review',
};

const READINESS_CRITERIA = [
  'Blocked: missing essential identity, birth details, or contact information.',
  'Partial: core fields exist but verification, payment, or key inputs are still pending.',
  'Almost ready: nearly complete dossier needing only one quick confirmation or review.',
  'Ready to process: complete, verified client dossier ready for report synthesis or delivery.',
];

const COMPLEXITY_CRITERIA = [
  'Standard: routine intake with straightforward processing needs.',
  'Moderate: balanced multi-modal case requiring typical practitioner review.',
  'Elevated: executive, ambiguous, or multi-issue notes requiring senior attention.',
  'High-touch: sensitive, urgent, or multi-stakeholder advisory dossier needing specialist escalation.',
];

export async function evaluateDossierDecision(
  req: DecisionTriageRequest
): Promise<DecisionTriageResult> {
  const decisionsAi = getDecisionsClient();

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string; resolution: 'low' | 'medium' }
    | { type: 'document'; data: string; mime_type: 'application/pdf'; resolution: 'low' | 'medium' }
  > = [];

  if (req.dossier && Object.keys(req.dossier).length > 0) {
    inputBlocks.push({
      type: 'text',
      text: `Client Dossier JSON:\n${JSON.stringify(req.dossier)}\n`,
    });
  }
  if (req.notes && req.notes.trim()) {
    inputBlocks.push({
      type: 'text',
      text: `Practitioner / Intake Notes:\n${req.notes.trim().slice(0, 8000)}\n`,
    });
  }
  if (req.attachmentBase64 && req.attachmentBase64.trim().length > 40) {
    const { data, mimeType } = stripDataUrlPrefix(
      req.attachmentBase64,
      req.attachmentMimeType || 'image/jpeg'
    );
    if (mimeType === 'application/pdf') {
      inputBlocks.push({
        type: 'document',
        data,
        mime_type: 'application/pdf',
        resolution: 'low',
      });
    } else if (mimeType.startsWith('image/')) {
      inputBlocks.push({
        type: 'image',
        data,
        mime_type: mimeType,
        resolution: 'low',
      });
    }
  }

  if (inputBlocks.length === 0) {
    throw new Error('Select a client dossier or enter intake notes to run calibrated scoring.');
  }

  const result = await decisionsAi.decisions.create({
    model: DECISION_MODEL,
    input: inputBlocks,
    questions: {
      intake_complete: {
        type: 'noul',
        instructions:
          'Does this client dossier contain enough identity, birth, and verification information to proceed to assessment report generation?',
        criteria: {
          true_description: 'Core name, birth date/time/place, and intake details are present and coherent.',
          false_description: 'Missing key birth details, pending contact info, or incomplete submission.',
        },
      },
      priority_followup: {
        type: 'noul',
        instructions:
          'Do the dossier status or intake notes signal urgent follow-up, payment/verification delay, or special handling attention?',
        criteria: {
          true_description: 'Urgent timeline, unresolved blocker, pending payment/verification, or explicit escalation cue.',
          false_description: 'Routine pacing with no urgent blockers or escalation requests.',
        },
      },
      recommended_department: {
        type: 'choice',
        instructions:
          'Which EKASA practice department best fits this client dossier and notes?',
        criteria: {
          executive_advisory: 'Leadership, business strategy, executive coaching, or founder profiles.',
          career_counselling: 'Student, career transition, skill alignment, or role fit assessments.',
          wellness_holistic: 'Personal growth, relationships, balance, chakra, or holistic wellbeing.',
          operations_review: 'Incomplete submission, payment/ID verification, or data cleanup needed first.',
          other: 'Does not clearly fit the departments above.',
        },
      },
      routing_stage: {
        type: 'choice',
        instructions:
          'What is the best next operational workflow route for this dossier?',
        criteria: {
          ready_for_processing: 'Ready for IT skill confirmation and report generation.',
          needs_onboarding_followup: 'Needs onboarding desk verification, payment check, or missing data.',
          counsellor_review: 'Report is locked/finalized or ready for counselling session and delivery.',
          other: 'Needs manual coordinator review.',
        },
      },
      readiness_score: {
        type: 'score',
        instructions:
          'Rate the operational readiness of this client dossier from blocked to ready to process.',
        criteria: READINESS_CRITERIA,
      },
      complexity_score: {
        type: 'score',
        instructions:
          'Rate the advisory and processing complexity of this client dossier from standard to high-touch.',
        criteria: COMPLEXITY_CRITERIA,
      },
    },
  });

  const answers = result.answers;
  if (!answers) {
    throw new Error('Decisions API returned no calibrated answers for this input.');
  }

  const getNoul = (key: string) => {
    const a = answers[key];
    if (a?.type !== 'noul') {
      throw new Error(`Missing calibrated yes/no answer for ${key}.`);
    }
    return {
      probability: Number(a.noul.toFixed(4)),
      confidence: Number(a.confidence.toFixed(4)),
      verdict: a.noul >= 0.5,
    };
  };

  const getChoice = (key: string, labels: Record<string, string>) => {
    const a = answers[key];
    if (a?.type !== 'choice') {
      throw new Error(`Missing calibrated choice answer for ${key}.`);
    }
    const probs: Record<string, number> = {};
    for (const [k, v] of Object.entries(a.probabilities || {})) {
      probs[k] = Number(v.toFixed(4));
    }
    return {
      choice: a.choice,
      label: labels[a.choice] || a.choice,
      confidence: Number(a.confidence.toFixed(4)),
      probabilities: probs,
    };
  };

  const getScore = (key: string, criteria: string[]) => {
    const a = answers[key];
    if (a?.type !== 'score') {
      throw new Error(`Missing calibrated score answer for ${key}.`);
    }
    const maxScore = criteria.length - 1;
    const topEntry = Object.entries(a.probabilities || {}).sort(([, x], [, y]) => y - x)[0]?.[0];
    const probs: Record<string, number> = {};
    for (const [k, v] of Object.entries(a.probabilities || {})) {
      probs[k] = Number(v.toFixed(4));
    }
    return {
      score: Number(a.score.toFixed(3)),
      maxScore,
      normalizedPct: Math.round(Math.max(0, Math.min(100, (a.score / maxScore) * 100))),
      topLevelLabel: (topEntry && a.legend?.[topEntry]) || criteria[Math.round(a.score)] || '',
      confidence: Number(a.confidence.toFixed(4)),
      legend: a.legend || {},
      probabilities: probs,
    };
  };

  return {
    model: DECISION_MODEL,
    evaluatedAtIso: new Date().toISOString(),
    intakeComplete: getNoul('intake_complete'),
    priorityFollowup: getNoul('priority_followup'),
    recommendedDepartment: getChoice('recommended_department', DEPARTMENT_LABELS),
    routingStage: getChoice('routing_stage', ROUTING_LABELS),
    readinessScore: getScore('readiness_score', READINESS_CRITERIA),
    complexityScore: getScore('complexity_score', COMPLEXITY_CRITERIA),
  };
}

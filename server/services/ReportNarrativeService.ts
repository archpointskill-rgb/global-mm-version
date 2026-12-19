import { GoogleGenAI } from '@google/genai';
import type {
  AstrologyData,
  ChakraData,
  FaceReadingData,
  HandwritingData,
  LockedCoreData,
  PalmReadingData,
  PhrasedReportSections,
  SkillId,
  VoiceAcousticData,
} from '../../src/types/ekasa.ts';
import {
  resolveBrainDominance,
  resolveLearnerPattern,
  resolveVakProfile,
} from '../../src/utils/ekasaReportHelpers.ts';
import { EKASA_SKILL_DEFINITIONS } from '../skills/skillDefinitions.ts';

const NARRATIVE_MODEL = 'gemini-4-hydrogen';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Narrative service key is not configured on the server. Check environment secrets to enable personalized narratives.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const NARRATIVE_SCHEMA = {
  type: 'object',
  properties: {
    leadershipSummary: {
      type: 'string',
      description: '3-4 sentences synthesizing the client leadership percentages with their specific face, palm, voice, and chart cues.',
    },
    brainDominanceSummary: {
      type: 'string',
      description: '3-4 sentences explaining the client Left/Right brain percentages and top quadrants in plain, executive language.',
    },
    vakSummary: {
      type: 'string',
      description: '2-3 sentences translating their exact V/A/K percentages into practical learning and communication habits.',
    },
    learnerPatternSummary: {
      type: 'string',
      description: '2-3 sentences explaining their primary and secondary learner pattern and how to thrive in growth or study.',
    },
    iaceqExplanations: {
      type: 'object',
      properties: {
        iq: { type: 'string', description: '2-3 personalized sentences for Intellectual Strength (IS) score using client cues.' },
        aq: { type: 'string', description: '2-3 personalized sentences for Adversity Strength (AS) score using client cues.' },
        cq: { type: 'string', description: '2-3 personalized sentences for Creative Strength (CS) score using client cues.' },
        eq: { type: 'string', description: '2-3 personalized sentences for Emotional Strength (ES) score using client cues.' },
      },
      required: ['iq', 'aq', 'cq', 'eq'],
    },
    numerologyBehavior: {
      type: 'string',
      description: '3-4 sentences linking Birth Number, Life Path Number, archetype, strengths, challenges, and palm tendencies.',
    },
    handwritingParagraph: {
      type: 'string',
      description: '4-5 cohesive sentences weaving together pen pressure, margins, spacing, slant, traits, and practitioner notes.',
    },
    careerRationales: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          domain: { type: 'string' },
          rationale: { type: 'string', description: '1-2 tailored sentences explaining why this exact career fits this client.' },
        },
        required: ['domain', 'rationale'],
      },
    },
    chakraNarrative: {
      type: 'string',
      description: '2-3 sentences summarizing energetic balance if chakra data is provided, or a clean note if pending.',
    },
  },
  required: [
    'leadershipSummary',
    'brainDominanceSummary',
    'vakSummary',
    'learnerPatternSummary',
    'iaceqExplanations',
    'numerologyBehavior',
    'handwritingParagraph',
    'careerRationales',
    'chakraNarrative',
  ],
};

export interface NarrativeGenerationInput {
  clientName: string;
  gender: 'female' | 'male' | 'other';
  coreData: LockedCoreData;
  skillInputs?: {
    face?: FaceReadingData;
    palm?: PalmReadingData;
    handwriting?: HandwritingData;
    astrology?: AstrologyData;
    voice?: VoiceAcousticData;
    chakra?: ChakraData;
    notesBySkill?: Partial<Record<SkillId, string>>;
  };
}

export async function generatePersonalizedNarratives(
  input: NarrativeGenerationInput
): Promise<PhrasedReportSections> {
  const ai = getClient();
  const { clientName, gender, coreData, skillInputs } = input;
  const brain = resolveBrainDominance(coreData);
  const vak = resolveVakProfile(coreData);
  const learner = resolveLearnerPattern(coreData);
  const pronouns =
    gender === 'female' ? 'she/her' : gender === 'male' ? 'he/him' : 'they/them';

  const contextPayload = {
    client: { name: clientName, pronouns },
    lockedCoreMetrics: {
      birdCombination: coreData.birdCombinationLabel,
      innerBird: coreData.innerBird,
      outerBird: coreData.outerBird,
      leadership: coreData.leadership,
      brainDominance: {
        leftBrainPct: brain.leftBrainPct,
        rightBrainPct: brain.rightBrainPct,
        dominantHemisphere: brain.dominantHemisphere,
        primaryQuadrant: brain.primaryQuadrant,
        secondaryQuadrant: brain.secondaryQuadrant,
        quadrants: brain.quadrants,
      },
      vak: {
        visualPct: vak.visualPct,
        auditoryPct: vak.auditoryPct,
        kinestheticPct: vak.kinestheticPct,
        primaryModality: vak.primaryModality,
        secondaryModality: vak.secondaryModality,
      },
      learnerPattern: {
        primaryPattern: learner.primaryPattern,
        secondaryPattern: learner.secondaryPattern,
        scores: learner.scores,
      },
      iacesStrengths: {
        IS_Intellectual: coreData.iaceq.iq,
        AS_Adversity: coreData.iaceq.aq,
        CS_Creative: coreData.iaceq.cq,
        ES_Emotional: coreData.iaceq.eq,
      },
      numerology: {
        birthNumber: coreData.numerology.birthNumber,
        lifePathNumber: coreData.numerology.lifePathNumber,
        coreArchetype: coreData.numerology.coreArchetype,
        strengths: coreData.numerology.strengths,
        challenges: coreData.numerology.challenges,
      },
      astrology: coreData.astrologySummary,
      voice: coreData.voiceSummary,
      handwriting: coreData.handwritingSignalSummary,
      faceSummary: coreData.faceSummary,
      palmSummary: coreData.palmSummary,
      careerDomains: coreData.careerDomains,
      chakraProvided: coreData.chakraProvided,
      chakraCenters: coreData.chakraCenters || [],
    },
    observedSkillNotes: skillInputs?.notesBySkill || {},
    extraSignals: {
      face: skillInputs?.face
        ? {
            upperZone: skillInputs.face.upperZone,
            middleZone: skillInputs.face.middleZone,
            lowerZone: skillInputs.face.lowerZone,
            eyeExpression: skillInputs.face.eyeExpression,
            foreheadClarity: skillInputs.face.foreheadClarity,
            constitutionalType: skillInputs.face.constitutionalType,
            facialProfile: skillInputs.face.facialProfile,
            noseType: skillInputs.face.noseType,
            note: skillInputs.face.ambiguityFlag,
          }
        : undefined,
      palm: skillInputs?.palm
        ? {
            handElement: skillInputs.palm.handElement,
            heartLine: skillInputs.palm.heartLine,
            headLine: skillInputs.palm.headLine,
            lifeLine: skillInputs.palm.lifeLine,
            fateLine: skillInputs.palm.fateLine,
            dominantMount: skillInputs.palm.dominantMount,
            cheiroHandType: skillInputs.palm.cheiroHandType,
            note: skillInputs.palm.ambiguityFlag,
          }
        : undefined,
      handwriting: skillInputs?.handwriting
        ? {
            topMargin: skillInputs.handwriting.topMargin,
            penPressure: skillInputs.handwriting.penPressure,
            baselineAngle: skillInputs.handwriting.baselineAngle,
            letterSize: skillInputs.handwriting.letterSize,
            lineSpacing: skillInputs.handwriting.lineSpacing,
            wordSpacing: skillInputs.handwriting.wordSpacing,
            slantAngle: skillInputs.handwriting.slantAngle,
            dominantZone: skillInputs.handwriting.dominantZone,
            connectiveForm: skillInputs.handwriting.connectiveForm,
            writingRhythm: skillInputs.handwriting.writingRhythm,
            traits: skillInputs.handwriting.graphologyTraits,
            note: skillInputs.handwriting.ambiguityFlag,
          }
        : undefined,
    },
  };

  const activeRulebookSummary = (
    ['face', 'palm', 'handwriting', 'astrology', 'voice', 'chakra'] as SkillId[]
  )
    .map((id) => {
      const def = EKASA_SKILL_DEFINITIONS[id];
      const checks = def.mandatoryChecks.map((c) => `  - ${c}`).join('\n');
      return `${def.title} (v${def.version} — ${def.methodology}):\n${checks}`;
    })
    .join('\n');

  const interaction = await ai.interactions.create({
    model: NARRATIVE_MODEL,
    system_instruction: [
      'You are a senior executive advisory report writer for Arch Point Wellness Pvt. Ltd. (EKASA Global).',
      'Write warm, precise, deeply individualized prose strictly grounded in the provided lockedCoreMetrics and observedSkillNotes for THIS single client.',
      'ACTIVE SKILL RULEBOOKS & MANDATORY CHECKS:',
      activeRulebookSummary,
      'CRITICAL RULES:',
      '1. NEVER alter, contradict, or invent any percentage, score, Bird type, zodiac sign, number, or career domain name.',
      '2. Always use the terminology "Intellectual Strength (IS)", "Adversity Strength (AS)", "Creative Strength (CS)", and "Emotional Strength (ES)" — never write "IQ", "AQ", "CQ", "EQ", or "quotient".',
      '3. Make every paragraph unmistakably specific to THIS client by referencing their actual facial, palm, graphology, voice, astrology, and numerology cues rather than generic boilerplate.',
      '4. Keep tone executive, empathetic, grounded, non-fatalistic, and actionable—no mystical jargon, doom predictions, or medical claims.',
      '5. For careerRationales, return exactly one entry per domain in lockedCoreMetrics.careerDomains, preserving the exact domain string order.',
      '6. Never mention internal engines, models, or automated writing tools in the prose.',
    ].join('\n'),
    input: [
      {
        type: 'text',
        text: `Write the personalized EKASA Global narrative sections for ${clientName} (${pronouns}) using this locked dossier JSON:\n${JSON.stringify(contextPayload)}`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: NARRATIVE_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Model returned an empty response while drafting personalized report narratives.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Model returned non-JSON output while drafting personalized report narratives.');
  }

  const pickString = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallback;

  const expObj =
    parsed.iaceqExplanations && typeof parsed.iaceqExplanations === 'object'
      ? (parsed.iaceqExplanations as Record<string, unknown>)
      : {};

  const rawCareers = Array.isArray(parsed.careerRationales)
    ? (parsed.careerRationales as Array<Record<string, unknown>>)
    : [];

  const careerRationales = coreData.careerDomains.map((c, idx) => {
    const matched =
      rawCareers.find(
        (item) => typeof item?.domain === 'string' && item.domain.trim() === c.domain
      ) || rawCareers[idx];
    return {
      domain: c.domain,
      rationale: pickString(
        matched?.rationale,
        `${c.skillBasis} (${c.alignmentScore}% alignment).`
      ),
    };
  });

  return {
    leadershipSummary: pickString(parsed.leadershipSummary, ''),
    brainDominanceSummary: pickString(parsed.brainDominanceSummary, ''),
    vakSummary: pickString(parsed.vakSummary, ''),
    learnerPatternSummary: pickString(parsed.learnerPatternSummary, ''),
    iaceqExplanations: {
      iq: pickString(expObj.iq, `${clientName} scores ${coreData.iaceq.iq}/100 in Intellectual Strength (IS).`),
      aq: pickString(expObj.aq, `${clientName} scores ${coreData.iaceq.aq}/100 in Adversity Strength (AS).`),
      cq: pickString(expObj.cq, `${clientName} scores ${coreData.iaceq.cq}/100 in Creative Strength (CS).`),
      eq: pickString(expObj.eq, `${clientName} scores ${coreData.iaceq.eq}/100 in Emotional Strength (ES).`),
    },
    numerologyBehavior: pickString(parsed.numerologyBehavior, ''),
    handwritingParagraph: pickString(parsed.handwritingParagraph, ''),
    careerRationales,
    chakraNarrative: pickString(
      parsed.chakraNarrative,
      coreData.chakraProvided
        ? 'Genius Insights Chakra measurements integrated across verified energy centers.'
        : 'Chakra energetic measurements pending upload; final energetic section awaits Genius Insights scan integration.'
    ),
    phrasedAtIso: new Date().toISOString(),
    modelUsed: 'EKASA-Editorial-Engine',
    phrasingMode: 'ai_hybrid',
  };
}

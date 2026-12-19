import { GoogleGenAI } from '@google/genai';
import type {
  BirdType,
  FaceReadingData,
  HandwritingData,
  PalmReadingData,
} from '../../src/types/ekasa.ts';
import { EKASA_SKILL_DEFINITIONS } from '../skills/skillDefinitions.ts';

export type VisionSkillId = 'face' | 'palm' | 'handwriting';

export interface VisionAnalysisResult {
  skillId: VisionSkillId;
  structuredDraft: FaceReadingData | PalmReadingData | HandwritingData;
  practitionerNote: string;
  model: string;
}

const VISION_MODEL = 'gemini-4-hydrogen';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable image analysis.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function stripDataUrlPrefix(base64OrDataUrl: string, fallbackMime: string): {
  data: string;
  mimeType: string;
} {
  const trimmed = base64OrDataUrl.trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { mimeType: match[1].trim(), data: match[2].trim() };
  }
  return { mimeType: fallbackMime || 'image/jpeg', data: trimmed };
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

const BIRDS: readonly BirdType[] = ['Dove', 'Eagle', 'Owl', 'Peacock'];

const FACE_SCHEMA = {
  type: 'object',
  properties: {
    upperZone: {
      type: 'string',
      enum: ['broad_expansive', 'balanced_smooth', 'compact_focused'],
    },
    middleZone: {
      type: 'string',
      enum: ['prominent_cheekbones', 'harmonious_bridge', 'refined_delicate'],
    },
    lowerZone: {
      type: 'string',
      enum: ['strong_jawline', 'rounded_empathetic', 'tapered_expressive'],
    },
    eyeExpression: {
      type: 'string',
      enum: ['calm_receptive', 'piercing_analytical', 'warm_radiant', 'steady_observant'],
    },
    foreheadClarity: {
      type: 'string',
      enum: ['clear_open', 'lined_contemplative', 'high_imaginative'],
    },
    constitutionalType: {
      type: 'string',
      enum: ['Mental', 'Motive', 'Vital'],
    },
    facialProfile: {
      type: 'string',
      enum: ['Convex', 'Concave', 'Plain'],
    },
    noseType: {
      type: 'string',
      enum: ['Roman', 'Greek', 'Straight', 'Broad', 'Snub'],
    },
    primaryTemperamentSignal: {
      type: 'string',
      enum: ['Dove', 'Eagle', 'Owl', 'Peacock'],
    },
    practitionerNote: {
      type: 'string',
      description: 'Concise 1-2 sentence observation grounded strictly in visible facial proportions and lighting quality.',
    },
  },
  required: [
    'upperZone',
    'middleZone',
    'lowerZone',
    'eyeExpression',
    'foreheadClarity',
    'constitutionalType',
    'facialProfile',
    'noseType',
    'primaryTemperamentSignal',
    'practitionerNote',
  ],
};

const PALM_SCHEMA = {
  type: 'object',
  properties: {
    handElement: { type: 'string', enum: ['Earth', 'Air', 'Fire', 'Water'] },
    heartLine: {
      type: 'string',
      enum: ['deep_curved_warm', 'straight_measured', 'chained_sensitive'],
    },
    headLine: {
      type: 'string',
      enum: ['long_sloping_creative', 'straight_practical', 'forked_versatile'],
    },
    lifeLine: {
      type: 'string',
      enum: ['wide_sweeping_vital', 'close_steady_cautious', 'chained_adaptive'],
    },
    fateLine: {
      type: 'string',
      enum: ['clear_anchored', 'branching_multi_path', 'subtle_self_directed'],
    },
    dominantMount: {
      type: 'string',
      enum: ['Jupiter', 'Saturn', 'Apollo', 'Mercury', 'Venus', 'Luna'],
    },
    cheiroHandType: {
      type: 'string',
      enum: ['Elementary', 'Square', 'Spatulate', 'Philosophic', 'Conic', 'Psychic', 'Mixed'],
    },
    primaryTemperamentSignal: {
      type: 'string',
      enum: ['Dove', 'Eagle', 'Owl', 'Peacock'],
    },
    practitionerNote: {
      type: 'string',
      description: 'Concise 1-2 sentence observation citing visible palm shape, finger length ratio, and major crease paths.',
    },
  },
  required: [
    'handElement',
    'heartLine',
    'headLine',
    'lifeLine',
    'fateLine',
    'dominantMount',
    'cheiroHandType',
    'primaryTemperamentSignal',
    'practitionerNote',
  ],
};

const HANDWRITING_SCHEMA = {
  type: 'object',
  properties: {
    topMargin: { type: 'string', enum: ['narrow', 'balanced', 'wide'] },
    penPressure: { type: 'string', enum: ['light', 'medium', 'heavy'] },
    baselineAngle: { type: 'string', enum: ['ascending', 'level', 'descending'] },
    letterSize: { type: 'string', enum: ['small', 'medium', 'large'] },
    lineSpacing: { type: 'string', enum: ['tight', 'balanced', 'wide'] },
    wordSpacing: { type: 'string', enum: ['close', 'balanced', 'wide'] },
    slantAngle: { type: 'string', enum: ['left_reclined', 'vertical', 'right_inclined'] },
    dominantZone: { type: 'string', enum: ['Upper', 'Middle', 'Lower', 'Balanced'] },
    connectiveForm: {
      type: 'string',
      enum: ['Garlands', 'Arcades', 'Angles', 'Threads', 'Mixed'],
    },
    writingRhythm: {
      type: 'string',
      enum: ['Spontaneous_Rhythmic', 'Controlled_Steady', 'Rigid_Restrained'],
    },
    graphologyTraits: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 concise traits strictly derived from the observed stroke features.',
    },
    primaryTemperamentSignal: {
      type: 'string',
      enum: ['Dove', 'Eagle', 'Owl', 'Peacock'],
    },
    practitionerNote: {
      type: 'string',
      description: 'Concise 1-2 sentence observation citing visible baseline, slant, spacing, and pen pressure.',
    },
  },
  required: [
    'topMargin',
    'penPressure',
    'baselineAngle',
    'letterSize',
    'lineSpacing',
    'wordSpacing',
    'slantAngle',
    'dominantZone',
    'connectiveForm',
    'writingRhythm',
    'graphologyTraits',
    'primaryTemperamentSignal',
    'practitionerNote',
  ],
};

const PROMPTS: Record<VisionSkillId, { instruction: string; schema: Record<string, unknown> }> = {
  face: {
    instruction:
      'Analyze this portrait strictly for classical Mianxiang / three-zone facial physiognomy features (forehead/upper zone, cheekbones-nose/middle zone, jaw-chin/lower zone, eye expression, forehead clarity, constitutional type, profile, nose shape). Pick the best-fitting enum values based ONLY on what is genuinely visible in THIS image. Vary classifications faithfully—do not default to Dove/balanced unless truly observed. Note any lighting or angle caveat in practitionerNote.',
    schema: FACE_SCHEMA,
  },
  palm: {
    instruction:
      'Analyze this palm photo strictly for classical Chiromancy / Cheiro hand proportions and visible creases (hand element from palm length vs finger length: square palm+short fingers=Earth, square palm+long fingers=Air, oblong palm+short fingers=Fire, oblong palm+long fingers=Water; heart, head, life, fate line paths; dominant mount; hand type). Pick the best-fitting enum values based ONLY on what is genuinely visible in THIS image. Note any crease visibility or angle caveat in practitionerNote.',
    schema: PALM_SCHEMA,
  },
  handwriting: {
    instruction:
      'Analyze this handwriting sample strictly for classical Graphology visual features (top margin, ink/pen pressure, baseline slope, letter size, line spacing, word spacing, slant direction, vertical zone emphasis, connective strokes, writing rhythm). Pick the best-fitting enum values based ONLY on what is genuinely visible in THIS image. Return 2-4 specific traits grounded in those exact strokes and note any photo skew/clarity caveat in practitionerNote.',
    schema: HANDWRITING_SCHEMA,
  },
};

export async function analyzeModalityImage(params: {
  skillId: VisionSkillId;
  imageBase64: string;
  mimeType?: string;
}): Promise<VisionAnalysisResult> {
  const ai = getClient();
  const { data, mimeType } = stripDataUrlPrefix(
    params.imageBase64,
    params.mimeType || 'image/jpeg'
  );
  const spec = PROMPTS[params.skillId];
  const liveSkill = EKASA_SKILL_DEFINITIONS[params.skillId];
  const rulebookBrief = [
    `ACTIVE SKILL RULEBOOK: ${liveSkill.title} (v${liveSkill.version})`,
    `METHODOLOGY: ${liveSkill.methodology}`,
    `MANDATORY CHECKS:\n${liveSkill.mandatoryChecks.map((c, idx) => `${idx + 1}. ${c}`).join('\n')}`,
    `RULEBOOK REFERENCE EXCERPT:\n${liveSkill.markdownRulebook.slice(0, 4500)}`,
  ].join('\n\n');

  const interaction = await ai.interactions.create({
    model: VISION_MODEL,
    system_instruction:
      'You are an objective visual feature extractor for a practitioner personality assessment platform. Classify only the observable visual proportions in the submitted image into the exact JSON schema provided, following the active skill rulebook below. Do not invent identical defaults across different images.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data,
      },
      {
        type: 'text',
        text: `${spec.instruction}\n\n${rulebookBrief}`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: spec.schema,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error(`No structured output returned for ${params.skillId} image.`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(`Model returned non-JSON output for ${params.skillId} analysis.`);
  }

  const note =
    typeof parsed.practitionerNote === 'string' && parsed.practitionerNote.trim()
      ? parsed.practitionerNote.trim()
      : `Extracted from uploaded ${params.skillId} image; verify in Workbench.`;

  if (params.skillId === 'face') {
    const face: FaceReadingData = {
      upperZone: pickEnum(parsed.upperZone, ['broad_expansive', 'balanced_smooth', 'compact_focused'], 'balanced_smooth'),
      middleZone: pickEnum(parsed.middleZone, ['prominent_cheekbones', 'harmonious_bridge', 'refined_delicate'], 'harmonious_bridge'),
      lowerZone: pickEnum(parsed.lowerZone, ['strong_jawline', 'rounded_empathetic', 'tapered_expressive'], 'rounded_empathetic'),
      eyeExpression: pickEnum(parsed.eyeExpression, ['calm_receptive', 'piercing_analytical', 'warm_radiant', 'steady_observant'], 'steady_observant'),
      foreheadClarity: pickEnum(parsed.foreheadClarity, ['clear_open', 'lined_contemplative', 'high_imaginative'], 'clear_open'),
      constitutionalType: pickEnum(parsed.constitutionalType, ['Mental', 'Motive', 'Vital'], 'Mental'),
      facialProfile: pickEnum(parsed.facialProfile, ['Convex', 'Concave', 'Plain'], 'Plain'),
      noseType: pickEnum(parsed.noseType, ['Roman', 'Greek', 'Straight', 'Broad', 'Snub'], 'Straight'),
      primaryTemperamentSignal: pickEnum(parsed.primaryTemperamentSignal, BIRDS, 'Owl'),
      ambiguityFlag: note,
    };
    return { skillId: 'face', structuredDraft: face, practitionerNote: note, model: 'EKASA-Feature-Analysis' };
  }

  if (params.skillId === 'palm') {
    const palm: PalmReadingData = {
      handElement: pickEnum(parsed.handElement, ['Earth', 'Air', 'Fire', 'Water'], 'Air'),
      heartLine: pickEnum(parsed.heartLine, ['deep_curved_warm', 'straight_measured', 'chained_sensitive'], 'straight_measured'),
      headLine: pickEnum(parsed.headLine, ['long_sloping_creative', 'straight_practical', 'forked_versatile'], 'straight_practical'),
      lifeLine: pickEnum(parsed.lifeLine, ['wide_sweeping_vital', 'close_steady_cautious', 'chained_adaptive'], 'wide_sweeping_vital'),
      fateLine: pickEnum(parsed.fateLine, ['clear_anchored', 'branching_multi_path', 'subtle_self_directed'], 'subtle_self_directed'),
      dominantMount: pickEnum(parsed.dominantMount, ['Jupiter', 'Saturn', 'Apollo', 'Mercury', 'Venus', 'Luna'], 'Mercury'),
      cheiroHandType: pickEnum(parsed.cheiroHandType, ['Elementary', 'Square', 'Spatulate', 'Philosophic', 'Conic', 'Psychic', 'Mixed'], 'Mixed'),
      primaryTemperamentSignal: pickEnum(parsed.primaryTemperamentSignal, BIRDS, 'Owl'),
      ambiguityFlag: note,
    };
    return { skillId: 'palm', structuredDraft: palm, practitionerNote: note, model: 'EKASA-Feature-Analysis' };
  }

  const traits = Array.isArray(parsed.graphologyTraits)
    ? parsed.graphologyTraits.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 5)
    : [];

  const hw: HandwritingData = {
    topMargin: pickEnum(parsed.topMargin, ['narrow', 'balanced', 'wide'], 'balanced'),
    penPressure: pickEnum(parsed.penPressure, ['light', 'medium', 'heavy'], 'medium'),
    baselineAngle: pickEnum(parsed.baselineAngle, ['ascending', 'level', 'descending'], 'level'),
    letterSize: pickEnum(parsed.letterSize, ['small', 'medium', 'large'], 'medium'),
    lineSpacing: pickEnum(parsed.lineSpacing, ['tight', 'balanced', 'wide'], 'balanced'),
    wordSpacing: pickEnum(parsed.wordSpacing, ['close', 'balanced', 'wide'], 'balanced'),
    slantAngle: pickEnum(parsed.slantAngle, ['left_reclined', 'vertical', 'right_inclined'], 'vertical'),
    dominantZone: pickEnum(parsed.dominantZone, ['Upper', 'Middle', 'Lower', 'Balanced'], 'Balanced'),
    connectiveForm: pickEnum(parsed.connectiveForm, ['Garlands', 'Arcades', 'Angles', 'Threads', 'Mixed'], 'Mixed'),
    writingRhythm: pickEnum(parsed.writingRhythm, ['Spontaneous_Rhythmic', 'Controlled_Steady', 'Rigid_Restrained'], 'Controlled_Steady'),
    graphologyTraits: traits.length > 0 ? traits : ['Observed balanced script structure'],
    primaryTemperamentSignal: pickEnum(parsed.primaryTemperamentSignal, BIRDS, 'Owl'),
    ambiguityFlag: note,
  };
  return { skillId: 'handwriting', structuredDraft: hw, practitionerNote: note, model: 'EKASA-Feature-Analysis' };
}

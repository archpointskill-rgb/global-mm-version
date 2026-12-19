import type {
  AstrologyData,
  BirdType,
  FaceReadingData,
  HandwritingData,
  PalmReadingData,
} from '../types/ekasa';

const SIGN_TO_ELEMENT: Record<string, 'Fire' | 'Earth' | 'Air' | 'Water'> = {
  Aries: 'Fire',
  Leo: 'Fire',
  Sagittarius: 'Fire',
  Taurus: 'Earth',
  Virgo: 'Earth',
  Capricorn: 'Earth',
  Gemini: 'Air',
  Libra: 'Air',
  Aquarius: 'Air',
  Cancer: 'Water',
  Scorpio: 'Water',
  Pisces: 'Water',
};

/**
 * Generates neutral, chart-differentiated fallback drafts ONLY when a photo
 * has not yet been uploaded or visually extracted, preventing every client
 * from collapsing into the same hardcoded Water/Luna/Dove defaults.
 */
export function deriveAstrologyAlignedDrafts(astrology: AstrologyData): {
  face: FaceReadingData;
  palm: PalmReadingData;
  handwriting: HandwritingData;
} {
  const bird: BirdType = astrology.primaryTemperamentSignal;
  const sunEl = SIGN_TO_ELEMENT[astrology.sunSign] || 'Earth';
  const moonEl = SIGN_TO_ELEMENT[astrology.moonSign] || 'Air';
  const ascEl = SIGN_TO_ELEMENT[astrology.ascendantSign] || sunEl;

  const faceByBird: Record<BirdType, Omit<FaceReadingData, 'primaryTemperamentSignal' | 'ambiguityFlag'>> = {
    Eagle: {
      upperZone: 'compact_focused',
      middleZone: 'prominent_cheekbones',
      lowerZone: 'strong_jawline',
      eyeExpression: 'piercing_analytical',
      foreheadClarity: 'clear_open',
      constitutionalType: 'Motive',
      facialProfile: 'Convex',
      noseType: 'Roman',
    },
    Owl: {
      upperZone: 'compact_focused',
      middleZone: 'refined_delicate',
      lowerZone: 'tapered_expressive',
      eyeExpression: 'steady_observant',
      foreheadClarity: 'lined_contemplative',
      constitutionalType: 'Mental',
      facialProfile: 'Concave',
      noseType: 'Straight',
    },
    Peacock: {
      upperZone: 'broad_expansive',
      middleZone: 'prominent_cheekbones',
      lowerZone: 'tapered_expressive',
      eyeExpression: 'warm_radiant',
      foreheadClarity: 'high_imaginative',
      constitutionalType: 'Vital',
      facialProfile: 'Convex',
      noseType: 'Greek',
    },
    Dove: {
      upperZone: 'balanced_smooth',
      middleZone: 'harmonious_bridge',
      lowerZone: 'rounded_empathetic',
      eyeExpression: 'calm_receptive',
      foreheadClarity: 'clear_open',
      constitutionalType: 'Vital',
      facialProfile: 'Plain',
      noseType: 'Broad',
    },
  };

  const palmByElement: Record<
    'Fire' | 'Earth' | 'Air' | 'Water',
    Omit<PalmReadingData, 'primaryTemperamentSignal' | 'ambiguityFlag'>
  > = {
    Fire: {
      handElement: 'Fire',
      heartLine: 'straight_measured',
      headLine: 'forked_versatile',
      lifeLine: 'wide_sweeping_vital',
      fateLine: 'clear_anchored',
      dominantMount: 'Jupiter',
      cheiroHandType: 'Spatulate',
    },
    Earth: {
      handElement: 'Earth',
      heartLine: 'straight_measured',
      headLine: 'straight_practical',
      lifeLine: 'close_steady_cautious',
      fateLine: 'clear_anchored',
      dominantMount: 'Saturn',
      cheiroHandType: 'Square',
    },
    Air: {
      handElement: 'Air',
      heartLine: 'chained_sensitive',
      headLine: 'forked_versatile',
      lifeLine: 'chained_adaptive',
      fateLine: 'branching_multi_path',
      dominantMount: 'Mercury',
      cheiroHandType: 'Philosophic',
    },
    Water: {
      handElement: 'Water',
      heartLine: 'deep_curved_warm',
      headLine: 'long_sloping_creative',
      lifeLine: 'wide_sweeping_vital',
      fateLine: 'subtle_self_directed',
      dominantMount: 'Luna',
      cheiroHandType: 'Conic',
    },
  };

  const hwByElement: Record<
    'Fire' | 'Earth' | 'Air' | 'Water',
    Omit<HandwritingData, 'primaryTemperamentSignal' | 'ambiguityFlag'>
  > = {
    Fire: {
      topMargin: 'narrow',
      penPressure: 'heavy',
      baselineAngle: 'ascending',
      letterSize: 'large',
      lineSpacing: 'balanced',
      wordSpacing: 'wide',
      slantAngle: 'right_inclined',
      dominantZone: 'Lower',
      connectiveForm: 'Angles',
      writingRhythm: 'Spontaneous_Rhythmic',
      graphologyTraits: ['Decisive drive & momentum', 'Assertive expressive energy'],
    },
    Earth: {
      topMargin: 'balanced',
      penPressure: 'medium',
      baselineAngle: 'level',
      letterSize: 'small',
      lineSpacing: 'tight',
      wordSpacing: 'balanced',
      slantAngle: 'vertical',
      dominantZone: 'Middle',
      connectiveForm: 'Arcades',
      writingRhythm: 'Controlled_Steady',
      graphologyTraits: ['Structured analytical consistency', 'Grounded execution discipline'],
    },
    Air: {
      topMargin: 'wide',
      penPressure: 'light',
      baselineAngle: 'ascending',
      letterSize: 'medium',
      lineSpacing: 'wide',
      wordSpacing: 'wide',
      slantAngle: 'left_reclined',
      dominantZone: 'Upper',
      connectiveForm: 'Threads',
      writingRhythm: 'Spontaneous_Rhythmic',
      graphologyTraits: ['Quick lateral synthesis', 'Independent conceptual clarity'],
    },
    Water: {
      topMargin: 'balanced',
      penPressure: 'light',
      baselineAngle: 'level',
      letterSize: 'medium',
      lineSpacing: 'balanced',
      wordSpacing: 'close',
      slantAngle: 'right_inclined',
      dominantZone: 'Middle',
      connectiveForm: 'Garlands',
      writingRhythm: 'Controlled_Steady',
      graphologyTraits: ['Empathetic responsiveness', 'Harmonious relational poise'],
    },
  };

  return {
    face: {
      ...faceByBird[bird],
      primaryTemperamentSignal: bird,
      ambiguityFlag: `Provisional baseline derived from ${astrology.sunSign}/${astrology.ascendantSign} chart; upload a face photo for vision extraction.`,
    },
    palm: {
      ...palmByElement[ascEl],
      primaryTemperamentSignal: bird,
      ambiguityFlag: `Provisional ${ascEl}-element baseline (${astrology.ascendantSign} Lagna); upload a palm photo for vision extraction.`,
    },
    handwriting: {
      ...hwByElement[moonEl],
      primaryTemperamentSignal: bird,
      ambiguityFlag: `Provisional ${moonEl}-element baseline (${astrology.moonSign} Moon); upload a handwriting sample for vision extraction.`,
    },
  };
}

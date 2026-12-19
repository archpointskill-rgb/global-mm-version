import type { BirdType, VoiceAcousticData } from '../../src/types/ekasa.ts';

export interface VoiceEvaluation {
  vocalProfileLabel: string;
  signalBird: BirdType;
  composureScore: number;
  expressiveRangeScore: number;
  scores: {
    relationship: number;
    concept: number;
    task: number;
    object: number;
    eqDelta: number;
    iqDelta: number;
    cqDelta: number;
    aqDelta: number;
  };
}

export class VoiceAcousticEngine {
  public static evaluate(input: VoiceAcousticData): VoiceEvaluation {
    const pitchVariance = input.pitchHzStd;
    const pause = input.pauseRatio;
    const onset = input.onsetRatePerSec;
    const centroid = input.spectralCentroidHz;

    let relationship = 0;
    let concept = 0;
    let task = 0;
    let object = 0;
    let eqDelta = 0;
    let iqDelta = 0;
    let cqDelta = 0;
    let aqDelta = 0;

    // Pacing & pause ratio
    if (pause >= 0.22 && pause <= 0.42) {
      relationship += 5;
      eqDelta += 4;
    } else if (pause < 0.22) {
      task += 5;
      aqDelta += 4;
    } else {
      object += 4;
      iqDelta += 3;
    }

    // Expressive pitch variation
    if (pitchVariance > 32) {
      concept += 5;
      relationship += 3;
      cqDelta += 5;
    } else if (pitchVariance >= 16) {
      relationship += 4;
      task += 3;
      eqDelta += 4;
    } else {
      object += 5;
      task += 4;
      iqDelta += 4;
    }

    // Syllabic onset rate
    if (onset >= 3.8) {
      concept += 3;
      task += 3;
      aqDelta += 3;
    } else {
      relationship += 4;
      eqDelta += 3;
    }

    // Spectral centroid brightness
    const vocalProfileLabel =
      pitchVariance <= 22 && pause >= 0.2
        ? 'Warm, Measured & Composed Cadence'
        : pitchVariance > 32 && centroid > 1650
          ? 'Expressive, Resonant & Persuasive Delivery'
          : onset >= 3.8
            ? 'Crisp, Decisive & Action-Paced Articulation'
            : 'Calm, Reflective & Grounded Tone';

    const composureScore = Math.max(
      55,
      Math.min(96, Math.round(78 + (pause >= 0.18 && pause <= 0.4 ? 10 : -4) - Math.max(0, pitchVariance - 38) * 0.3))
    );
    const expressiveRangeScore = Math.max(
      50,
      Math.min(96, Math.round(62 + pitchVariance * 0.75 + (centroid > 1400 ? 6 : 0)))
    );

    return {
      vocalProfileLabel,
      signalBird: input.primaryTemperamentSignal,
      composureScore,
      expressiveRangeScore,
      scores: {
        relationship,
        concept,
        task,
        object,
        eqDelta,
        iqDelta,
        cqDelta,
        aqDelta,
      },
    };
  }
}

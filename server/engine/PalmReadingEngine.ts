import type { BirdType, PalmReadingData } from '../../src/types/ekasa.ts';

export interface PalmEvaluation {
  traits: string[];
  chiromancySummary: string;
  signalBird: BirdType;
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

export class PalmReadingEngine {
  public static evaluate(input: PalmReadingData): PalmEvaluation {
    const traits: string[] = [];
    let relationship = 0;
    let concept = 0;
    let task = 0;
    let object = 0;
    let eqDelta = 0;
    let iqDelta = 0;
    let cqDelta = 0;
    let aqDelta = 0;

    // Elemental Hand Typing
    if (input.handElement === 'Water') {
      traits.push('Intuitive emotional sensitivity');
      relationship += 6;
      eqDelta += 5;
      cqDelta += 2;
    } else if (input.handElement === 'Fire') {
      traits.push('Dynamic, visionary initiative');
      task += 5;
      concept += 5;
      aqDelta += 4;
      cqDelta += 3;
    } else if (input.handElement === 'Earth') {
      traits.push('Grounded, dependable practicality');
      task += 6;
      object += 5;
      aqDelta += 4;
    } else {
      traits.push('Analytical curiosity & structured communication');
      object += 5;
      concept += 5;
      iqDelta += 5;
    }

    // Heart Line
    if (input.heartLine === 'deep_curved_warm') {
      traits.push('Wholehearted relational loyalty');
      relationship += 5;
      eqDelta += 4;
    } else if (input.heartLine === 'straight_measured') {
      traits.push('Calm emotional boundary clarity');
      object += 4;
      iqDelta += 3;
    } else {
      traits.push('Finely tuned interpersonal empathy');
      relationship += 4;
      eqDelta += 3;
      cqDelta += 2;
    }

    // Head Line
    if (input.headLine === 'long_sloping_creative') {
      traits.push('Imaginative lateral synthesis');
      concept += 5;
      cqDelta += 5;
    } else if (input.headLine === 'straight_practical') {
      traits.push('Concrete step-by-step reasoning');
      object += 5;
      task += 4;
      iqDelta += 5;
    } else {
      traits.push('Dual analytical-creative versatility');
      concept += 4;
      object += 3;
      iqDelta += 3;
      cqDelta += 3;
    }

    // Life Line & Fate Line
    if (input.lifeLine === 'wide_sweeping_vital') {
      traits.push('Sustained vitality & resilience');
      aqDelta += 4;
      task += 3;
    } else if (input.lifeLine === 'close_steady_cautious') {
      traits.push('Deliberate energy conservation');
      object += 3;
      iqDelta += 2;
    } else {
      traits.push('Adaptive responsiveness across life chapters');
      concept += 3;
      cqDelta += 3;
    }

    if (input.fateLine === 'clear_anchored') {
      task += 4;
      aqDelta += 3;
    } else if (input.fateLine === 'branching_multi_path') {
      concept += 4;
      cqDelta += 3;
    } else {
      relationship += 3;
      eqDelta += 2;
    }

    // Dominant Planetary Mount
    if (input.dominantMount === 'Jupiter') {
      traits.push('Natural leadership & principled ambition');
      task += 4;
      aqDelta += 3;
    } else if (input.dominantMount === 'Saturn') {
      traits.push('Methodical discipline & structural responsibility');
      object += 4;
      iqDelta += 3;
    } else if (input.dominantMount === 'Apollo') {
      traits.push('Aesthetic appreciation & expressive flair');
      concept += 4;
      cqDelta += 4;
    } else if (input.dominantMount === 'Mercury') {
      traits.push('Persuasive strategic communication');
      concept += 3;
      iqDelta += 3;
    } else if (input.dominantMount === 'Venus') {
      traits.push('Warm hospitality & relational devotion');
      relationship += 5;
      eqDelta += 4;
    } else {
      traits.push('Reflective intuition & creative depth');
      relationship += 3;
      cqDelta += 4;
    }

    // Cheirognomy: Cheiro's Seven Hand Types
    if (input.cheiroHandType === 'Square') {
      traits.push('Methodical orderliness & respect for logic');
      object += 5;
      task += 4;
      iqDelta += 4;
    } else if (input.cheiroHandType === 'Spatulate') {
      traits.push('Inventive independence & energetic originality');
      concept += 5;
      task += 4;
      cqDelta += 4;
      aqDelta += 3;
    } else if (input.cheiroHandType === 'Philosophic') {
      traits.push('Analytical truth-seeking & calm deliberation');
      object += 6;
      iqDelta += 5;
    } else if (input.cheiroHandType === 'Conic' || input.cheiroHandType === 'Psychic') {
      traits.push('Artistic intuition & idealistic empathy');
      relationship += 5;
      concept += 4;
      cqDelta += 4;
      eqDelta += 4;
    } else if (input.cheiroHandType === 'Mixed') {
      traits.push('Versatile multi-domain adaptability');
      concept += 4;
      relationship += 3;
      cqDelta += 3;
    } else if (input.cheiroHandType === 'Elementary') {
      traits.push('Direct pragmatic endurance');
      task += 5;
      aqDelta += 3;
    }

    // Left vs Right Hand Divergence
    if (input.handComparison === 'Marked_Divergence') {
      traits.push('Self-molded adaptive growth beyond innate traits');
      aqDelta += 4;
      cqDelta += 3;
    }

    const cheiroNote = [
      input.cheiroHandType ? `${input.cheiroHandType} hand` : '',
      input.handedness || '',
      input.handComparison ? input.handComparison.replace(/_/g, ' ') : '',
    ].filter(Boolean);

    const chiromancySummary = `${input.handElement} element${cheiroNote.length ? ` (${cheiroNote.join(', ')})` : ''} with ${input.dominantMount} mount dominance, ${(input.heartLine || 'deep_curved_warm').replace(/_/g, ' ')} heart line, and ${(input.headLine || 'long_sloping_creative').replace(/_/g, ' ')} head line`;

    return {
      traits: Array.from(new Set(traits)),
      chiromancySummary,
      signalBird: input.primaryTemperamentSignal,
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

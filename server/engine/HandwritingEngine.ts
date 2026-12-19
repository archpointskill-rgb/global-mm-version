import type { BirdType, HandwritingData } from '../../src/types/ekasa.ts';

export interface HandwritingEvaluation {
  traits: string[];
  pressureStyle: string;
  socialSpacing: string;
  emotionalOrientation: string;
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

export class HandwritingEngine {
  public static evaluate(input: HandwritingData): HandwritingEvaluation {
    const traits: string[] = [];
    let relationship = 0;
    let concept = 0;
    let task = 0;
    let object = 0;
    let eqDelta = 0;
    let iqDelta = 0;
    let cqDelta = 0;
    let aqDelta = 0;

    // 1. Top Margin
    if (input.topMargin === 'balanced') {
      traits.push('Considerate protocol awareness');
      relationship += 4;
      task += 3;
      eqDelta += 3;
    } else if (input.topMargin === 'wide') {
      traits.push('Reflective personal composure');
      concept += 4;
      iqDelta += 2;
    } else {
      traits.push('Immediate action orientation');
      task += 4;
      aqDelta += 3;
    }

    // 2. Pen Pressure
    const pressureStyle =
      input.penPressure === 'heavy'
        ? 'firm conviction and steady emotional stamina'
        : input.penPressure === 'light'
          ? 'delicate emotional sensitivity and adaptable poise'
          : 'measured resilience with balanced energy allocation';

    if (input.penPressure === 'light') {
      traits.push('Sensitive emotional responsiveness');
      relationship += 5;
      concept += 3;
      eqDelta += 4;
      cqDelta += 2;
    } else if (input.penPressure === 'heavy') {
      traits.push('Determined follow-through');
      task += 5;
      object += 4;
      aqDelta += 4;
    } else {
      traits.push('Balanced mental endurance');
      task += 3;
      relationship += 3;
      eqDelta += 2;
      iqDelta += 2;
    }

    // 3. Baseline Angle
    if (input.baselineAngle === 'ascending') {
      traits.push('Constructive optimism');
      concept += 4;
      relationship += 2;
      cqDelta += 3;
      aqDelta += 3;
    } else if (input.baselineAngle === 'level') {
      traits.push('Steady emotional equilibrium');
      task += 4;
      relationship += 3;
      eqDelta += 4;
      iqDelta += 3;
    } else {
      traits.push('Cautious reflective pacing');
      object += 3;
      iqDelta += 2;
    }

    // 4. Letter Size
    if (input.letterSize === 'small') {
      traits.push('Focused analytical concentration');
      object += 5;
      task += 4;
      iqDelta += 5;
    } else if (input.letterSize === 'large') {
      traits.push('Expressive interpersonal presence');
      relationship += 4;
      concept += 4;
      cqDelta += 4;
    } else {
      traits.push('Adaptable social-to-detail balance');
      relationship += 3;
      task += 3;
      eqDelta += 3;
    }

    // 5. Line Spacing
    if (input.lineSpacing === 'wide') {
      traits.push('Clear mental perspective and boundary clarity');
      concept += 4;
      iqDelta += 3;
    } else if (input.lineSpacing === 'balanced') {
      traits.push('Organized clarity of thought');
      task += 4;
      iqDelta += 3;
    } else {
      traits.push('Dense immersive engagement');
      object += 3;
      task += 3;
    }

    // 6. Word Spacing
    const socialSpacing =
      input.wordSpacing === 'close'
        ? 'warm closeness and natural affinity for collaborative trust'
        : input.wordSpacing === 'wide'
          ? 'thoughtful autonomy and deliberate personal boundaries'
          : 'graceful interpersonal distance with approachable warmth';

    if (input.wordSpacing === 'close') {
      traits.push('Warm relational bonding');
      relationship += 5;
      eqDelta += 4;
    } else if (input.wordSpacing === 'wide') {
      traits.push('Independent self-containment');
      object += 4;
      concept += 3;
      iqDelta += 3;
    } else {
      traits.push('Harmonious social poise');
      relationship += 4;
      eqDelta += 3;
    }

    // 7. Slant Angle
    const emotionalOrientation =
      input.slantAngle === 'right_inclined'
        ? 'empathetic outward warmth and heartfelt responsiveness'
        : input.slantAngle === 'left_reclined'
          ? 'guarded inner reflection before trusting'
          : 'calm objective poise and self-regulated expression';

    if (input.slantAngle === 'right_inclined') {
      traits.push('Heart-led empathetic expression');
      relationship += 6;
      eqDelta += 5;
    } else if (input.slantAngle === 'vertical') {
      traits.push('Self-regulated objective calm');
      task += 4;
      object += 3;
      iqDelta += 4;
    } else {
      traits.push('Observant internal deliberation');
      object += 4;
      concept += 3;
      iqDelta += 3;
    }

    // 8. Vertical Zone Emphasis (Amend & Ruiz Graphology)
    if (input.dominantZone === 'Upper') {
      traits.push('Abstract conceptual ideals & intellectual focus');
      concept += 4;
      iqDelta += 4;
    } else if (input.dominantZone === 'Middle') {
      traits.push('Practical daily adaptability & social poise');
      relationship += 4;
      eqDelta += 3;
    } else if (input.dominantZone === 'Lower') {
      traits.push('Grounded physical drive & material execution');
      task += 4;
      aqDelta += 4;
    }

    // 9. Dominant Connective Form
    if (input.connectiveForm === 'Garlands') {
      traits.push('Warm receptive flow & approachable empathy');
      relationship += 5;
      eqDelta += 4;
    } else if (input.connectiveForm === 'Angles') {
      traits.push('Sharp analytical precision & decisive structure');
      object += 5;
      task += 4;
      iqDelta += 4;
    } else if (input.connectiveForm === 'Arcades') {
      traits.push('Protective poise & structured self-control');
      task += 4;
      aqDelta += 3;
    } else if (input.connectiveForm === 'Threads') {
      traits.push('Fast intuitive synthesis & lateral agility');
      concept += 5;
      cqDelta += 4;
    }

    // 10. Rhythm & Form Quality
    if (input.writingRhythm === 'Spontaneous_Rhythmic') {
      traits.push('Natural expressive momentum & creative fluency');
      cqDelta += 3;
    } else if (input.writingRhythm === 'Controlled_Steady') {
      traits.push('Disciplined consistency under structured routines');
      aqDelta += 3;
    }

    const combinedTraits = Array.from(new Set([...(input.graphologyTraits || []), ...traits])).slice(0, 9);

    const maxAxis = Math.max(relationship, concept, task, object);
    let signalBird: BirdType = input.primaryTemperamentSignal;
    if (!signalBird) {
      if (maxAxis === relationship) signalBird = 'Dove';
      else if (maxAxis === concept) signalBird = 'Peacock';
      else if (maxAxis === task) signalBird = 'Eagle';
      else signalBird = 'Owl';
    }

    return {
      traits: combinedTraits,
      pressureStyle,
      socialSpacing,
      emotionalOrientation,
      signalBird,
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

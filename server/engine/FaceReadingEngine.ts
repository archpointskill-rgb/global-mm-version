import type { BirdType, FaceReadingData } from '../../src/types/ekasa.ts';

export interface FaceEvaluation {
  traits: string[];
  zoneSummary: string;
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

export class FaceReadingEngine {
  public static evaluate(input: FaceReadingData): FaceEvaluation {
    const traits: string[] = [];
    let relationship = 0;
    let concept = 0;
    let task = 0;
    let object = 0;
    let eqDelta = 0;
    let iqDelta = 0;
    let cqDelta = 0;
    let aqDelta = 0;

    // Upper Zone (Forehead)
    if (input.upperZone === 'broad_expansive') {
      traits.push('Big-picture conceptual foresight');
      concept += 6;
      iqDelta += 4;
      cqDelta += 3;
    } else if (input.upperZone === 'balanced_smooth') {
      traits.push('Harmonious reflective judgment');
      relationship += 4;
      concept += 3;
      eqDelta += 3;
    } else {
      traits.push('Focused tactical concentration');
      task += 5;
      object += 4;
      iqDelta += 3;
      aqDelta += 2;
    }

    // Middle Zone (Cheeks & Nose Bridge)
    if (input.middleZone === 'prominent_cheekbones') {
      traits.push('Natural executive presence & drive');
      task += 6;
      aqDelta += 4;
      cqDelta += 2;
    } else if (input.middleZone === 'harmonious_bridge') {
      traits.push('Balanced interpersonal diplomacy');
      relationship += 6;
      eqDelta += 4;
    } else {
      traits.push('Refined observational discernment');
      object += 5;
      iqDelta += 4;
    }

    // Lower Zone (Jaw & Chin)
    if (input.lowerZone === 'strong_jawline') {
      traits.push('Steadfast execution stamina');
      task += 6;
      object += 3;
      aqDelta += 5;
    } else if (input.lowerZone === 'rounded_empathetic') {
      traits.push('Warm, nurturing relational grounding');
      relationship += 6;
      eqDelta += 5;
    } else {
      traits.push('Expressive, persuasive articulation');
      concept += 5;
      relationship += 4;
      cqDelta += 4;
    }

    // Eye Expression
    if (input.eyeExpression === 'calm_receptive') {
      traits.push('Approachable, trust-building gaze');
      relationship += 5;
      eqDelta += 4;
    } else if (input.eyeExpression === 'piercing_analytical') {
      traits.push('Sharp strategic focus');
      task += 5;
      iqDelta += 4;
      aqDelta += 3;
    } else if (input.eyeExpression === 'warm_radiant') {
      traits.push('Charismatic social warmth');
      concept += 5;
      relationship += 4;
      cqDelta += 4;
      eqDelta += 3;
    } else {
      traits.push('Measured, detail-attentive observation');
      object += 6;
      iqDelta += 5;
    }

    // Forehead Clarity
    if (input.foreheadClarity === 'clear_open') {
      traits.push('Uncluttered emotional openness');
      eqDelta += 2;
    } else if (input.foreheadClarity === 'lined_contemplative') {
      traits.push('Deep contemplative persistence');
      iqDelta += 3;
      object += 3;
    } else {
      traits.push('High imaginative synthesis');
      cqDelta += 4;
      concept += 4;
    }

    // Constitutional Type (Mahfuze Husen Physiognomy Skill)
    if (input.constitutionalType === 'Mental') {
      traits.push('Mental-type conceptual discernment & sensitivity');
      iqDelta += 4;
      cqDelta += 3;
      concept += 4;
    } else if (input.constitutionalType === 'Motive') {
      traits.push('Motive-type persevering execution & energy');
      task += 5;
      aqDelta += 4;
      object += 3;
    } else if (input.constitutionalType === 'Vital') {
      traits.push('Vital-type warmth & social ease');
      relationship += 5;
      eqDelta += 4;
    }

    // Facial Profile
    if (input.facialProfile === 'Convex') {
      traits.push('Practical, energetic directness in action');
      task += 4;
      aqDelta += 3;
    } else if (input.facialProfile === 'Concave') {
      traits.push('Thoughtful, tactful reflective composure');
      object += 4;
      iqDelta += 3;
    } else if (input.facialProfile === 'Plain') {
      traits.push('Judicious equilibrium & balanced temperament');
      relationship += 3;
      eqDelta += 3;
    }

    // Nose Form
    if (input.noseType === 'Roman') {
      traits.push('Executive leadership & resolute initiative');
      task += 4;
      aqDelta += 3;
    } else if (input.noseType === 'Greek') {
      traits.push('Refined aesthetic sensibility & taste');
      concept += 4;
      cqDelta += 3;
    } else if (input.noseType === 'Broad') {
      traits.push('Broad-minded philosophical practicality');
      object += 3;
      iqDelta += 3;
    }

    const extraTags = [
      input.constitutionalType ? `${input.constitutionalType} type` : '',
      input.facialProfile ? `${input.facialProfile} profile` : '',
      input.noseType ? `${input.noseType} nose` : '',
    ].filter(Boolean);

    const zoneSummary = `${(input.upperZone || 'balanced_smooth').replace(/_/g, ' ')}, ${(input.middleZone || 'harmonious_bridge').replace(/_/g, ' ')}, ${(input.lowerZone || 'rounded_empathetic').replace(/_/g, ' ')} (${(input.eyeExpression || 'calm_receptive').replace(/_/g, ' ')}${extraTags.length ? ` · ${extraTags.join(', ')}` : ''})`;

    return {
      traits: Array.from(new Set(traits)),
      zoneSummary,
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

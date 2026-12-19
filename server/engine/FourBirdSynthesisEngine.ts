import crypto from 'node:crypto';
import type {
  AstrologyData,
  BirdType,
  ChakraData,
  FaceReadingData,
  HandwritingData,
  LearnerPatternProfile,
  LearnerPatternType,
  LockedCoreData,
  PalmReadingData,
  VakLearningProfile,
  VoiceAcousticData,
} from '../../src/types/ekasa.ts';
import { FaceReadingEngine } from './FaceReadingEngine.ts';
import { HandwritingEngine } from './HandwritingEngine.ts';
import { PalmReadingEngine } from './PalmReadingEngine.ts';
import { VoiceAcousticEngine } from './VoiceAcousticEngine.ts';
import { EKASA_SKILL_DEFINITIONS } from '../skills/skillDefinitions.ts';

interface BirdProfileCatalogEntry {
  traits: string[];
  hobbies: string[];
  careers: Array<{ domain: string; skillBasis: string }>;
}

const BIRD_PROFILE_CATALOG: Record<BirdType, BirdProfileCatalogEntry> = {
  Dove: {
    traits: [
      'Deeply empathetic and emotionally observant',
      'Calm under interpersonal friction; seeks authentic peace',
      'Loyal, patient listener who builds high-trust spaces',
      'Gentle yet persistent in values-driven commitments',
      'Intuitively attuned to unspoken emotional dynamics',
      'Naturally cooperative and supportive of team harmony',
      'Reflective processor who prefers thoughtful clarity over haste',
      'Warm, approachable presence that puts people at ease',
      'Sensitive to harsh criticism; thrives in encouraging cultures',
      'Conscientious steward of promises and relationships',
      'Prefers meaningful depth over superficial social breadth',
      'Creative when anchored in emotional safety and purpose',
      'Steady, grounding anchor during personal or team transitions',
    ],
    hobbies: [
      'Mindful Journaling & Reflective Creative Writing',
      'Acoustic Music, Vocal Harmony, or Classical Arts',
      'Botanical Care, Nature Photography & Restorative Walks',
      'Culinary Craft & Hosting Intimate Gatherings',
      'Community Volunteering & Guided Mentoring',
    ],
    careers: [
      { domain: 'Counseling Psychology & Holistic Wellness Coaching', skillBasis: 'High emotional attunement and non-judgmental listening' },
      { domain: 'Human Resources, People Culture & Talent Retention', skillBasis: 'Conflict mediation and relational trust stewardship' },
      { domain: 'Early Childhood or Integrative Education & Learning Design', skillBasis: 'Patient encouragement and adaptive instructional empathy' },
      { domain: 'Healthcare Patient Advocacy & Care Coordination', skillBasis: 'Composed bedside reassurance and detail care' },
      { domain: 'Client Relationship Management & Boutique Advisory', skillBasis: 'Long-term rapport continuity and high-touch service' },
      { domain: 'UX Research & Human-Centered Service Design', skillBasis: 'Observing unspoken user needs and behavioral nuance' },
      { domain: 'Non-Profit Program Stewardship & Community Outreach', skillBasis: 'Values-anchored collaboration and stakeholder care' },
      { domain: 'Editorial Curation, Storytelling & Brand Voice Strategy', skillBasis: 'Warm, resonant phrasing and human-first framing' },
      { domain: 'Mediation, Ombuds & Organizational Harmony Consulting', skillBasis: 'De-escalation poise and fair multi-party listening' },
      { domain: 'Hospitality Experience & Retreat Curation', skillBasis: 'Creating restorative, thoughtfully paced environments' },
    ],
  },
  Eagle: {
    traits: [
      'Decisive, results-focused, and comfortable taking ownership',
      'Direct communicator who values clarity and momentum',
      'Energized by ambitious targets and measurable breakthroughs',
      'Natural crisis leader who stabilizes uncertain situations',
      'Independent thinker willing to challenge stalled conventions',
      'Action-biased planner who turns vision into execution milestones',
      'High competitive stamina and resilience under pressure',
      'Respects competence, candor, and accountability',
      'Quickly prioritizes high-leverage levers over minor distractions',
      'Confident decision-maker in time-sensitive scenarios',
      'Protective of team mission and operational standards',
      'Learns fastest through real-world execution and ownership',
      'Commands natural authority in executive rooms',
    ],
    hobbies: [
      'Strategic Endurance Sports & Martial Disciplines',
      'Competitive Strategy Games & Executive Case Challenges',
      'Angel / Venture Market Analysis & Portfolio Modeling',
      'Mountain Trekking & Outdoor Expedition Planning',
      'Public Debate & Keynote Leadership Forums',
    ],
    careers: [
      { domain: 'Executive Leadership & Venture Operations', skillBasis: 'High-conviction decision velocity and accountability' },
      { domain: 'Management Consulting & Turnaround Strategy', skillBasis: 'Rapid bottleneck diagnosis and milestone execution' },
      { domain: 'Enterprise Sales Leadership & Strategic Partnerships', skillBasis: 'Direct persuasion and target ownership' },
      { domain: 'Product Management & Commercial Growth Strategy', skillBasis: 'Prioritizing market impact and cross-functional delivery' },
      { domain: 'Corporate Law, Arbitration & High-Stakes Negotiation', skillBasis: 'Assertive advocacy and structured persuasion' },
      { domain: 'Investment Banking, Private Equity & Capital Allocation', skillBasis: 'Decisive risk-reward judgment under pressure' },
      { domain: 'Operations Directorship & Supply Chain Command', skillBasis: 'Systemic execution discipline and KPI rigor' },
      { domain: 'Entrepreneurship & Independent Practice Founding', skillBasis: 'Self-directed initiative and commercial resilience' },
      { domain: 'Crisis Management & Public Affairs Leadership', skillBasis: 'Steadiness and authoritative clarity during volatility' },
      { domain: 'Sports Management & High-Performance Coaching', skillBasis: 'Goal conditioning and competitive grit' },
    ],
  },
  Owl: {
    traits: [
      'Methodical, analytical, and deeply committed to accuracy',
      'Evaluates decisions through verifiable evidence and logic',
      'Calm, composed observer who notices subtle systemic flaws',
      'Structured planner who anticipates edge cases early',
      'Values intellectual integrity, depth, and technical rigor',
      'Measured communicator who speaks with precision',
      'Self-disciplined and dependable on complex solo projects',
      'Prefers clear rules, documented standards, and transparent metrics',
      'Patient researcher who verifies facts before committing',
      'Unflappable under analytical complexity',
      'Protective of quality, compliance, and long-term durability',
      'Continuous learner driven by mastery of craft',
      'Balances cautious risk assessment with steady execution',
    ],
    hobbies: [
      'Quantitative Puzzles, Chess & Logic Architecture',
      'Archival Research, Astronomy & Technical Reading',
      'Precision Horology, Woodworking or Scale Modeling',
      'Algorithmic Data Exploration & Personal Knowledge Systems',
      'Classical Instrumental Practice & Acoustic Engineering',
    ],
    careers: [
      { domain: 'Systems Architecture & Software Engineering', skillBasis: 'Rigorous structural logic and edge-case foresight' },
      { domain: 'Financial Auditing, Risk Compliance & Actuarial Science', skillBasis: 'Zero-gap verification and quantitative discipline' },
      { domain: 'Data Science, Quantitative Research & Econometrics', skillBasis: 'Evidence-grounded modeling and pattern validation' },
      { domain: 'Clinical Diagnostics, Pathology & Biomedical Research', skillBasis: 'Patient precision and protocol adherence' },
      { domain: 'Cybersecurity Engineering & Governance Frameworks', skillBasis: 'Threat-model scrutiny and defensive rigor' },
      { domain: 'Patent Law, Regulatory Policy & Technical Compliance', skillBasis: 'Methodical interpretation of formal rulesets' },
      { domain: 'Quality Assurance Engineering & Process Optimization', skillBasis: 'Systematic defect prevention and repeatability' },
      { domain: 'Academic Research & Scientific Writing', skillBasis: 'Deep domain mastery and citation discipline' },
      { domain: 'Supply Chain Analytics & Precision Logistics', skillBasis: 'Deterministic forecasting and variance control' },
      { domain: 'Architectural Engineering & Structural Design', skillBasis: 'Exact tolerances and enduring structural planning' },
    ],
  },
  Peacock: {
    traits: [
      'Charismatic, expressive, and naturally persuasive communicator',
      'Energized by creative ideation, storytelling, and collaboration',
      'Quickly builds rapport across diverse personality types',
      'Optimistic catalyst who inspires momentum in groups',
      'Imaginative synthesizer connecting unexpected concepts',
      'Socially agile and observant of audience energy',
      'Thrives in dynamic, expressive, people-facing environments',
      'Generous with encouragement and public recognition',
      'Adapts messaging effortlessly to inspire buy-in',
      'Brings warmth, color, and vitality into structured teams',
      'Prefers variety, visibility, and creative autonomy',
      'Turns abstract ideas into engaging narratives',
      'Balances playful curiosity with heartfelt social connection',
    ],
    hobbies: [
      'Public Speaking, Theater & Expressive Storytelling',
      'Visual Brand Design, Photography & Film Curation',
      'Social Hosting, Cultural Festivals & Travel Journaling',
      'Podcasting, Music Production & Vocal Performance',
      'Creative Ideation Workshops & Trend Curation',
    ],
    careers: [
      { domain: 'Brand Strategy, Creative Direction & Marketing Leadership', skillBasis: 'Compelling narrative framing and aesthetic instinct' },
      { domain: 'Public Relations, Media Hosting & Communications Advisory', skillBasis: 'Charismatic audience engagement and poise' },
      { domain: 'Keynote Facilitation, Corporate Training & L&D', skillBasis: 'Energetic delivery and rapid group rapport' },
      { domain: 'Experiential Event Architecture & Luxury Hospitality', skillBasis: 'Sensory curation and memorable social design' },
      { domain: 'Creative Entrepreneurship & Lifestyle Brand Founding', skillBasis: 'Visionary storytelling and community magnetism' },
      { domain: 'Talent Acquisition, Executive Recruiting & Culture Evangelism', skillBasis: 'Enthusiastic persuasion and interpersonal warmth' },
      { domain: 'Product Marketing & Go-To-Market Storytelling', skillBasis: 'Translating technical features into human resonance' },
      { domain: 'Interior Design, Fashion Curation & Visual Merchandising', skillBasis: 'Expressive taste and trend synthesis' },
      { domain: 'Digital Media Production & Documentary Storytelling', skillBasis: 'Narrative pacing and emotional engagement' },
      { domain: 'Partnership Development & Community Ecosystem Building', skillBasis: 'Natural networking energy and relationship momentum' },
    ],
  },
};

const SIGN_ELEMENT_MAP: Record<string, 'Fire' | 'Earth' | 'Air' | 'Water'> = {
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

export interface SynthesisInputs {
  face: FaceReadingData;
  palm: PalmReadingData;
  handwriting: HandwritingData;
  astrology: AstrologyData;
  voice: VoiceAcousticData;
  chakra: ChakraData;
}

export class FourBirdSynthesisEngine {
  public static compileLockedCore(inputs: SynthesisInputs): {
    coreData: LockedCoreData;
    integrityHash: string;
  } {
    const faceEval = FaceReadingEngine.evaluate(inputs.face);
    const palmEval = PalmReadingEngine.evaluate(inputs.palm);
    const hwEval = HandwritingEngine.evaluate(inputs.handwriting);
    const voiceEval = VoiceAcousticEngine.evaluate(inputs.voice);

    // Weighted Bird Votes across the 5 verified modalities:
    // Inner Personality weighted heavily by Astrology (Moon/Ascendant), Palm (innate lines), and Handwriting
    // Outer Personality weighted heavily by Face (expression), Voice (delivery), and active Palm/Handwriting
    const innerVotes: Record<BirdType, number> = { Eagle: 0, Owl: 0, Dove: 0, Peacock: 0 };
    const outerVotes: Record<BirdType, number> = { Eagle: 0, Owl: 0, Dove: 0, Peacock: 0 };

    innerVotes[inputs.astrology.primaryTemperamentSignal] += 35;
    innerVotes[palmEval.signalBird] += 30;
    innerVotes[hwEval.signalBird] += 25;
    innerVotes[faceEval.signalBird] += 10;

    outerVotes[faceEval.signalBird] += 35;
    outerVotes[voiceEval.signalBird] += 30;
    outerVotes[hwEval.signalBird] += 20;
    outerVotes[palmEval.signalBird] += 15;

    const pickTopBird = (votes: Record<BirdType, number>): BirdType => {
      const order: BirdType[] = ['Dove', 'Owl', 'Eagle', 'Peacock'];
      return order.reduce((best, curr) => (votes[curr] > votes[best] ? curr : best), order[0]);
    };

    const innerBird = pickTopBird(innerVotes);
    const outerBird = pickTopBird(outerVotes);
    const birdCombinationLabel = `${innerBird} – ${outerBird}`;

    // Leadership 4-Axis Deterministic Scoring across Face, Palm, Handwriting & Voice
    let rel =
      18 +
      Math.round(faceEval.scores.relationship * 0.45) +
      Math.round(palmEval.scores.relationship * 0.45) +
      hwEval.scores.relationship +
      voiceEval.scores.relationship;
    let con =
      18 +
      Math.round(faceEval.scores.concept * 0.45) +
      Math.round(palmEval.scores.concept * 0.45) +
      hwEval.scores.concept +
      voiceEval.scores.concept;
    let tsk =
      18 +
      Math.round(faceEval.scores.task * 0.45) +
      Math.round(palmEval.scores.task * 0.45) +
      hwEval.scores.task +
      voiceEval.scores.task;
    let obj =
      18 +
      Math.round(faceEval.scores.object * 0.45) +
      Math.round(palmEval.scores.object * 0.45) +
      hwEval.scores.object +
      voiceEval.scores.object;

    const addBirdWeights = (bird: BirdType, weight: number) => {
      if (bird === 'Dove') {
        rel += 18 * weight;
        con += 6 * weight;
        tsk += 5 * weight;
        obj += 3 * weight;
      } else if (bird === 'Peacock') {
        con += 16 * weight;
        rel += 12 * weight;
        tsk += 3 * weight;
        obj += 2 * weight;
      } else if (bird === 'Eagle') {
        tsk += 18 * weight;
        con += 8 * weight;
        obj += 5 * weight;
        rel += 2 * weight;
      } else {
        obj += 18 * weight;
        tsk += 10 * weight;
        con += 4 * weight;
        rel += 2 * weight;
      }
    };

    addBirdWeights(innerBird, 1.1);
    addBirdWeights(outerBird, 0.9);

    if (inputs.palm.handElement === 'Water') rel += 8;
    if (inputs.palm.handElement === 'Fire') { tsk += 5; con += 5; }
    if (inputs.palm.handElement === 'Earth') { tsk += 6; obj += 5; }
    if (inputs.palm.handElement === 'Air') { con += 6; obj += 5; }

    const totalLead = rel + con + tsk + obj;
    const relationshipOriented = Math.round((rel / totalLead) * 100);
    const conceptDriven = Math.round((con / totalLead) * 100);
    const taskOriented = Math.round((tsk / totalLead) * 100);
    const objectDriven = Math.max(1, 100 - relationshipOriented - conceptDriven - taskOriented);

    // IACES Strength Scores (58-96 calibrated clinical range across all verified skill evaluators)
    const clampScore = (v: number) => Math.max(58, Math.min(96, Math.round(v)));
    let isBase =
      60 +
      Math.round(faceEval.scores.iqDelta * 0.45) +
      Math.round(palmEval.scores.iqDelta * 0.45) +
      hwEval.scores.iqDelta +
      voiceEval.scores.iqDelta;
    let asBase =
      58 +
      Math.round(faceEval.scores.aqDelta * 0.45) +
      Math.round(palmEval.scores.aqDelta * 0.45) +
      hwEval.scores.aqDelta +
      voiceEval.scores.aqDelta;
    let csBase =
      59 +
      Math.round(faceEval.scores.cqDelta * 0.45) +
      Math.round(palmEval.scores.cqDelta * 0.45) +
      hwEval.scores.cqDelta +
      voiceEval.scores.cqDelta;
    let esBase =
      60 +
      Math.round(faceEval.scores.eqDelta * 0.45) +
      Math.round(palmEval.scores.eqDelta * 0.45) +
      hwEval.scores.eqDelta +
      voiceEval.scores.eqDelta;

    if (innerBird === 'Dove' || outerBird === 'Dove') { esBase += 8; csBase += 3; }
    if (innerBird === 'Owl' || outerBird === 'Owl') { isBase += 8; asBase += 3; }
    if (innerBird === 'Eagle' || outerBird === 'Eagle') { asBase += 8; isBase += 4; }
    if (innerBird === 'Peacock' || outerBird === 'Peacock') { csBase += 8; esBase += 4; }

    // Stored under legacy key `iaceq` for Firestore schema compatibility; presented everywhere as IACES Strengths (IS, AS, CS, ES)
    const iaceq = {
      iq: clampScore(isBase),
      aq: clampScore(asBase),
      cq: clampScore(csBase),
      eq: clampScore(esBase),
    };

    // Left & Right Brain Dominance directly calibrated from all 5 verified client inputs + Drive Skill Rulebooks
    const sunEl = SIGN_ELEMENT_MAP[inputs.astrology.sunSign] || 'Fire';
    const moonEl = SIGN_ELEMENT_MAP[inputs.astrology.moonSign] || 'Water';
    const ascEl = SIGN_ELEMENT_MAP[inputs.astrology.ascendantSign] || 'Earth';

    let rawAnalyticalLeft = Math.max(10, objectDriven * 0.9 + Math.max(0, iaceq.iq - 55) * 0.55);
    let rawSequentialLeft = Math.max(10, taskOriented * 0.9 + Math.max(0, iaceq.aq - 55) * 0.55);
    let rawConceptualRight = Math.max(10, conceptDriven * 0.9 + Math.max(0, iaceq.cq - 55) * 0.55);
    let rawRelationalRight = Math.max(10, relationshipOriented * 0.9 + Math.max(0, iaceq.eq - 55) * 0.55);

    const calcSplit = (l: number, r: number) => {
      const sum = Math.max(1, l + r);
      const leftPct = Math.round((l / sum) * 100);
      return { leftPct, rightPct: 100 - leftPct };
    };

    // 1. Face Physiognomy (Mahfuze Husen + Three-Zone) Left vs Right contributions
    let faceAL = 10;
    let faceSL = 10;
    let faceCR = 10;
    let faceRR = 10;
    if (inputs.face.upperZone === 'compact_focused' || inputs.face.eyeExpression === 'piercing_analytical') faceAL += 9;
    if (inputs.face.eyeExpression === 'steady_observant' || inputs.face.foreheadClarity === 'lined_contemplative') faceAL += 7;
    if (inputs.face.lowerZone === 'strong_jawline' || inputs.face.middleZone === 'prominent_cheekbones') faceSL += 8;
    if (inputs.face.upperZone === 'broad_expansive' || inputs.face.foreheadClarity === 'high_imaginative') faceCR += 9;
    if (inputs.face.lowerZone === 'rounded_empathetic' || inputs.face.eyeExpression === 'calm_receptive' || inputs.face.eyeExpression === 'warm_radiant') faceRR += 9;
    if (inputs.face.constitutionalType === 'Mental') { faceAL += 6; faceCR += 6; }
    else if (inputs.face.constitutionalType === 'Motive') { faceSL += 10; faceAL += 3; }
    else if (inputs.face.constitutionalType === 'Vital') { faceRR += 10; faceCR += 3; }
    if (inputs.face.facialProfile === 'Convex') faceSL += 6;
    else if (inputs.face.facialProfile === 'Concave') faceAL += 6;
    if (inputs.face.noseType === 'Roman') faceSL += 5;
    else if (inputs.face.noseType === 'Greek') faceCR += 6;
    else if (inputs.face.noseType === 'Broad') faceAL += 5;

    rawAnalyticalLeft += faceAL - 10;
    rawSequentialLeft += faceSL - 10;
    rawConceptualRight += faceCR - 10;
    rawRelationalRight += faceRR - 10;
    const faceSplit = calcSplit(faceAL + faceSL, faceCR + faceRR);

    // 2. Palm Chiromancy (Cheiro Language of the Hand) Left vs Right contributions
    let palmAL = 10;
    let palmSL = 10;
    let palmCR = 10;
    let palmRR = 10;
    if (inputs.palm.headLine === 'straight_practical' || inputs.palm.dominantMount === 'Saturn') palmAL += 9;
    if (inputs.palm.handElement === 'Earth' || inputs.palm.fateLine === 'clear_anchored') palmSL += 8;
    if (inputs.palm.handElement === 'Air' || inputs.palm.dominantMount === 'Mercury') { palmAL += 5; palmCR += 5; }
    if (inputs.palm.headLine === 'long_sloping_creative' || inputs.palm.dominantMount === 'Apollo' || inputs.palm.handElement === 'Fire') palmCR += 9;
    if (inputs.palm.handElement === 'Water' || inputs.palm.heartLine === 'deep_curved_warm' || inputs.palm.dominantMount === 'Luna' || inputs.palm.dominantMount === 'Venus') palmRR += 10;
    if (inputs.palm.headLine === 'forked_versatile') { palmAL += 4; palmCR += 5; }
    if (inputs.palm.cheiroHandType === 'Square') { palmSL += 8; palmAL += 5; }
    else if (inputs.palm.cheiroHandType === 'Philosophic') { palmAL += 10; }
    else if (inputs.palm.cheiroHandType === 'Spatulate') { palmSL += 5; palmCR += 6; }
    else if (inputs.palm.cheiroHandType === 'Conic' || inputs.palm.cheiroHandType === 'Psychic') { palmCR += 7; palmRR += 8; }
    else if (inputs.palm.cheiroHandType === 'Elementary') { palmSL += 8; }

    rawAnalyticalLeft += palmAL - 10;
    rawSequentialLeft += palmSL - 10;
    rawConceptualRight += palmCR - 10;
    rawRelationalRight += palmRR - 10;
    const palmSplit = calcSplit(palmAL + palmSL, palmCR + palmRR);

    // 3. Handwriting Graphology (Amend & Ruiz) Left vs Right contributions
    let hwAL = 10;
    let hwSL = 10;
    let hwCR = 10;
    let hwRR = 10;
    if (inputs.handwriting.letterSize === 'small' || inputs.handwriting.slantAngle === 'vertical') hwAL += 8;
    if (inputs.handwriting.penPressure === 'heavy' || inputs.handwriting.topMargin === 'narrow') hwSL += 8;
    if (inputs.handwriting.baselineAngle === 'ascending' || inputs.handwriting.lineSpacing === 'wide') hwCR += 7;
    if (inputs.handwriting.slantAngle === 'right_inclined' || inputs.handwriting.wordSpacing === 'close') hwRR += 9;
    if (inputs.handwriting.slantAngle === 'left_reclined') hwAL += 6;
    if (inputs.handwriting.connectiveForm === 'Angles') { hwAL += 8; hwSL += 4; }
    else if (inputs.handwriting.connectiveForm === 'Arcades') { hwSL += 7; hwAL += 3; }
    else if (inputs.handwriting.connectiveForm === 'Garlands') { hwRR += 9; }
    else if (inputs.handwriting.connectiveForm === 'Threads') { hwCR += 9; }
    if (inputs.handwriting.dominantZone === 'Upper') { hwAL += 4; hwCR += 5; }
    else if (inputs.handwriting.dominantZone === 'Middle') { hwRR += 5; }
    else if (inputs.handwriting.dominantZone === 'Lower') { hwSL += 6; }

    rawAnalyticalLeft += hwAL - 10;
    rawSequentialLeft += hwSL - 10;
    rawConceptualRight += hwCR - 10;
    rawRelationalRight += hwRR - 10;
    const hwSplit = calcSplit(hwAL + hwSL, hwCR + hwRR);

    // 4. Vedic Astrology Elemental Polarity (Parāśari Signs & Ascendant) Left vs Right contributions
    let astroAL = 10;
    let astroSL = 10;
    let astroCR = 10;
    let astroRR = 10;
    for (const el of [sunEl, moonEl, ascEl]) {
      if (el === 'Earth') astroSL += 6;
      else if (el === 'Air') { astroAL += 5; astroCR += 2; }
      else if (el === 'Fire') astroCR += 6;
      else astroRR += 7;
    }
    rawAnalyticalLeft += astroAL - 10;
    rawSequentialLeft += astroSL - 10;
    rawConceptualRight += astroCR - 10;
    rawRelationalRight += astroRR - 10;
    const astroSplit = calcSplit(astroAL + astroSL, astroCR + astroRR);

    // 5. Voice Acoustics Left vs Right contributions
    let voiceAL = 10;
    let voiceSL = 10;
    let voiceCR = 10;
    let voiceRR = 10;
    if (inputs.voice.pitchHzStd < 20) voiceAL += 6;
    else if (inputs.voice.pitchHzStd >= 28) voiceCR += 7;
    if (inputs.voice.onsetRatePerSec >= 3.6) voiceSL += 6;
    if (inputs.voice.pauseRatio >= 0.24) voiceRR += 7;
    if (inputs.voice.energyRms >= 0.06) voiceSL += 4;
    if (inputs.voice.spectralCentroidHz >= 1650) voiceCR += 4;

    rawAnalyticalLeft += voiceAL - 10;
    rawSequentialLeft += voiceSL - 10;
    rawConceptualRight += voiceCR - 10;
    rawRelationalRight += voiceRR - 10;
    const voiceSplit = calcSplit(voiceAL + voiceSL, voiceCR + voiceRR);

    const rawBrainSum = rawAnalyticalLeft + rawSequentialLeft + rawConceptualRight + rawRelationalRight;
    const analyticalLeft = Math.round((rawAnalyticalLeft / rawBrainSum) * 100);
    const sequentialLeft = Math.round((rawSequentialLeft / rawBrainSum) * 100);
    const conceptualRight = Math.round((rawConceptualRight / rawBrainSum) * 100);
    const relationalRight = Math.max(1, 100 - analyticalLeft - sequentialLeft - conceptualRight);

    const leftBrainPct = analyticalLeft + sequentialLeft;
    const rightBrainPct = conceptualRight + relationalRight;
    const dominantHemisphere: NonNullable<LockedCoreData['brainDominance']>['dominantHemisphere'] =
      leftBrainPct >= 54
        ? 'Left-Brain Dominant'
        : rightBrainPct >= 54
          ? 'Right-Brain Dominant'
          : 'Whole-Brain Balanced';

    const rankedQuadrants = [
      { label: 'Upper Left (Analytical · IS)', score: analyticalLeft },
      { label: 'Lower Left (Sequential · AS)', score: sequentialLeft },
      { label: 'Upper Right (Conceptual · CS)', score: conceptualRight },
      { label: 'Lower Right (Interpersonal · ES)', score: relationalRight },
    ].sort((a, b) => b.score - a.score);

    const skillContributions = [
      {
        skill: 'Face Physiognomy',
        leftPct: faceSplit.leftPct,
        rightPct: faceSplit.rightPct,
        observedCue: [
          inputs.face.constitutionalType ? `${inputs.face.constitutionalType} Type` : '',
          (inputs.face.eyeExpression || 'balanced').replace(/_/g, ' '),
          inputs.face.facialProfile ? `${inputs.face.facialProfile} Profile` : '',
        ].filter(Boolean).join(' · '),
      },
      {
        skill: 'Palm Chiromancy',
        leftPct: palmSplit.leftPct,
        rightPct: palmSplit.rightPct,
        observedCue: [
          inputs.palm.cheiroHandType ? `${inputs.palm.cheiroHandType} Hand` : `${inputs.palm.handElement} Element`,
          (inputs.palm.headLine || 'balanced').replace(/_/g, ' '),
          `${inputs.palm.dominantMount} Mount`,
        ].filter(Boolean).join(' · '),
      },
      {
        skill: 'Handwriting Graphology',
        leftPct: hwSplit.leftPct,
        rightPct: hwSplit.rightPct,
        observedCue: [
          inputs.handwriting.connectiveForm || `${inputs.handwriting.letterSize} size`,
          `${(inputs.handwriting.slantAngle || 'vertical').replace(/_/g, ' ')} slant`,
          inputs.handwriting.dominantZone ? `${inputs.handwriting.dominantZone} zone` : `${inputs.handwriting.penPressure} pressure`,
        ].filter(Boolean).join(' · '),
      },
      {
        skill: 'Vedic Astrology',
        leftPct: astroSplit.leftPct,
        rightPct: astroSplit.rightPct,
        observedCue: `Sun ${inputs.astrology.sunSign} (${sunEl}) · Moon ${inputs.astrology.moonSign} (${moonEl}) · Lagna ${inputs.astrology.ascendantSign} (${ascEl})`,
      },
      {
        skill: 'Voice Acoustics',
        leftPct: voiceSplit.leftPct,
        rightPct: voiceSplit.rightPct,
        observedCue: `${voiceEval.vocalProfileLabel} (${inputs.voice.pitchHzMean} Hz · pause ${inputs.voice.pauseRatio})`,
      },
    ];

    const brainDominance: NonNullable<LockedCoreData['brainDominance']> = {
      leftBrainPct,
      rightBrainPct,
      dominantHemisphere,
      primaryQuadrant: rankedQuadrants[0].label,
      secondaryQuadrant: rankedQuadrants[1].label,
      quadrants: {
        analyticalLeft,
        sequentialLeft,
        conceptualRight,
        relationalRight,
      },
      skillContributions,
      skillBasis: `Grounded deterministically across Face (${skillContributions[0].observedCue}), Palm (${skillContributions[1].observedCue}), Graphology (${skillContributions[2].observedCue}), Astrology (${inputs.astrology.sunSign}/${inputs.astrology.moonSign}/${inputs.astrology.ascendantSign}), and Voice (${(voiceEval.vocalProfileLabel || 'balanced cadence').toLowerCase()}).`,
    };

    // Simultaneous VAK Learning Style Profile (Visual, Auditory & Kinesthetic active simultaneously)
    let rawVisual = 26 + (iaceq.iq - 55) * 0.45 + (iaceq.cq - 55) * 0.35 + conceptDriven * 0.35;
    let rawAuditory = 24 + (iaceq.eq - 55) * 0.4 + (iaceq.iq - 55) * 0.3 + relationshipOriented * 0.3;
    let rawKinesthetic = 24 + (iaceq.aq - 55) * 0.45 + taskOriented * 0.4 + objectDriven * 0.25;

    // Face & Palm Visual indicators
    if (inputs.face.upperZone === 'broad_expansive' || inputs.face.eyeExpression === 'steady_observant' || inputs.face.eyeExpression === 'piercing_analytical') {
      rawVisual += 9;
    }
    if (inputs.face.foreheadClarity === 'high_imaginative') rawVisual += 6;
    if (inputs.palm.handElement === 'Air' || inputs.palm.dominantMount === 'Apollo' || inputs.palm.headLine === 'long_sloping_creative') {
      rawVisual += 8;
    }
    if (inputs.handwriting.letterSize === 'large' || inputs.handwriting.lineSpacing === 'wide') rawVisual += 6;

    // Voice, Graphology & Astrology Auditory indicators
    if (inputs.voice.pitchHzStd >= 20) rawAuditory += 9;
    if (inputs.voice.pauseRatio >= 0.2 && inputs.voice.pauseRatio <= 0.4) rawAuditory += 7;
    if (inputs.voice.spectralCentroidHz >= 1400) rawAuditory += 5;
    if (inputs.palm.dominantMount === 'Mercury' || inputs.handwriting.wordSpacing === 'balanced') rawAuditory += 6;
    if (sunEl === 'Air' || moonEl === 'Water' || moonEl === 'Air') rawAuditory += 5;

    // Palm, Graphology, Face Jawline & Voice Kinesthetic indicators
    if (inputs.palm.handElement === 'Earth' || inputs.palm.handElement === 'Fire' || inputs.palm.lifeLine === 'wide_sweeping_vital') {
      rawKinesthetic += 9;
    }
    if (inputs.handwriting.penPressure === 'heavy' || inputs.handwriting.baselineAngle === 'ascending') rawKinesthetic += 8;
    if (inputs.face.lowerZone === 'strong_jawline' || inputs.face.middleZone === 'prominent_cheekbones') rawKinesthetic += 6;
    if (inputs.voice.energyRms >= 0.04 || inputs.voice.onsetRatePerSec >= 3.4) rawKinesthetic += 6;

    // Keep all 3 simultaneous modalities active (minimum floor so V, A, K always co-exist cleanly)
    const vakTotal = rawVisual + rawAuditory + rawKinesthetic;
    let visualPct = Math.max(20, Math.round((rawVisual / vakTotal) * 100));
    let auditoryPct = Math.max(20, Math.round((rawAuditory / vakTotal) * 100));
    let kinestheticPct = Math.max(20, 100 - visualPct - auditoryPct);
    const fixSum = visualPct + auditoryPct + kinestheticPct;
    if (fixSum !== 100) {
      visualPct += 100 - fixSum;
    }

    const vakRanked = (
      [
        { key: 'Visual' as const, pct: visualPct },
        { key: 'Auditory' as const, pct: auditoryPct },
        { key: 'Kinesthetic' as const, pct: kinestheticPct },
      ]
    ).sort((a, b) => b.pct - a.pct);

    const vak: VakLearningProfile = {
      visualPct,
      auditoryPct,
      kinestheticPct,
      primaryModality: vakRanked[0].key,
      secondaryModality: vakRanked[1].key,
      simultaneousProfileLabel: `Simultaneous Tri-Modal VAK (${vakRanked[0].key}-Led · Visual + Auditory + Kinesthetic)`,
      skillBasis: `Integrates visual observation (${(inputs.face.eyeExpression || 'balanced').replace(/_/g, ' ')} / ${(inputs.palm.headLine || 'balanced').replace(/_/g, ' ')}), auditory resonance (${(voiceEval.vocalProfileLabel || 'balanced cadence').toLowerCase()}, ${inputs.voice.pitchHzMean} Hz), and kinesthetic execution (${inputs.palm.handElement || 'Balanced'} hand / ${inputs.handwriting.penPressure || 'medium'} pressure).`,
    };

    // Learner Pattern Profile (Cognitive, Affective, Reflective, Integrative Learner)
    let rawCognitive =
      analyticalLeft * 0.9 +
      Math.max(0, iaceq.iq - 55) * 0.8 +
      objectDriven * 0.6;
    let rawAffective =
      relationalRight * 0.9 +
      Math.max(0, iaceq.eq - 55) * 0.8 +
      relationshipOriented * 0.6;
    let rawReflective =
      (inputs.face.foreheadClarity === 'lined_contemplative' ? 16 : 6) +
      (inputs.palm.dominantMount === 'Luna' || inputs.palm.dominantMount === 'Saturn' ? 12 : 4) +
      (inputs.handwriting.slantAngle === 'left_reclined' || inputs.handwriting.slantAngle === 'vertical' ? 10 : 4) +
      (inputs.handwriting.lineSpacing === 'wide' || inputs.handwriting.wordSpacing === 'wide' ? 10 : 4) +
      (inputs.voice.pauseRatio >= 0.25 ? 14 : 5) +
      (innerBird === 'Owl' || innerBird === 'Dove' ? 14 : 4) +
      Math.max(0, iaceq.iq - 60) * 0.3 +
      Math.max(0, iaceq.eq - 60) * 0.3;

    const brainBalanceBonus = Math.max(0, 22 - Math.abs(leftBrainPct - rightBrainPct)) * 1.4;
    const vakSpread = Math.max(visualPct, auditoryPct, kinestheticPct) - Math.min(visualPct, auditoryPct, kinestheticPct);
    const vakBalanceBonus = Math.max(0, 24 - vakSpread) * 1.1;
    const iacesArr = [iaceq.iq, iaceq.aq, iaceq.cq, iaceq.eq];
    const iacesBalanceBonus = Math.max(0, 24 - (Math.max(...iacesArr) - Math.min(...iacesArr))) * 1.0;

    let rawIntegrative =
      brainBalanceBonus +
      vakBalanceBonus +
      iacesBalanceBonus +
      conceptDriven * 0.65 +
      (inputs.palm.headLine === 'forked_versatile' ? 14 : 4) +
      (innerBird !== outerBird ? 12 : 4);

    if (innerBird === 'Owl' || outerBird === 'Owl') rawCognitive += 10;
    if (innerBird === 'Eagle' || outerBird === 'Eagle') rawCognitive += 6;
    if (innerBird === 'Dove' || outerBird === 'Dove') rawAffective += 10;
    if (innerBird === 'Peacock' || outerBird === 'Peacock') {
      rawAffective += 6;
      rawIntegrative += 8;
    }

    const patternSum = rawCognitive + rawAffective + rawReflective + rawIntegrative;
    const cognitiveScore = Math.round((rawCognitive / patternSum) * 100);
    const affectiveScore = Math.round((rawAffective / patternSum) * 100);
    const reflectiveScore = Math.round((rawReflective / patternSum) * 100);
    const integrativeScore = Math.max(1, 100 - cognitiveScore - affectiveScore - reflectiveScore);

    const rankedPatterns: Array<{ type: LearnerPatternType; score: number }> = [
      { type: 'Cognitive Learner' as const, score: cognitiveScore },
      { type: 'Affective Learner' as const, score: affectiveScore },
      { type: 'Reflective Learner' as const, score: reflectiveScore },
      { type: 'Integrative Learner' as const, score: integrativeScore },
    ].sort((a, b) => b.score - a.score);

    const learnerPattern: LearnerPatternProfile = {
      primaryPattern: rankedPatterns[0].type,
      secondaryPattern: rankedPatterns[1].type,
      scores: {
        cognitive: cognitiveScore,
        affective: affectiveScore,
        reflective: reflectiveScore,
        integrative: integrativeScore,
      },
      skillBasis: `Derived from ${brainDominance.dominantHemisphere} (${leftBrainPct}% L / ${rightBrainPct}% R), tri-modal VAK (${visualPct}% V / ${auditoryPct}% A / ${kinestheticPct}% K), ${birdCombinationLabel} temperament, and IACES Strength balance (IS ${iaceq.iq} · AS ${iaceq.aq} · CS ${iaceq.cq} · ES ${iaceq.eq}).`,
    };

    // Strict Bird Isolation Rule:
    // If innerBird === outerBird (e.g., Dove – Dove), draw traits, hobbies, and careers
    // exclusively from that bird's catalog + grounded Face/Palm/Handwriting observations so ungrounded bird influences are NEVER leaked!
    const primaryCatalog = BIRD_PROFILE_CATALOG[innerBird];
    const secondaryCatalog = BIRD_PROFILE_CATALOG[outerBird];

    const skillObservedTraits = [
      ...faceEval.traits.slice(0, 2),
      ...palmEval.traits.slice(0, 2),
      ...hwEval.traits.slice(0, 2),
    ];

    const personalityTraits =
      innerBird === outerBird
        ? Array.from(new Set([...skillObservedTraits, ...primaryCatalog.traits])).slice(0, 13)
        : Array.from(
            new Set([
              ...skillObservedTraits,
              ...primaryCatalog.traits.slice(0, 6),
              ...secondaryCatalog.traits.slice(0, 5),
            ])
          ).slice(0, 13);

    const hobbySkills =
      innerBird === outerBird
        ? primaryCatalog.hobbies.slice(0, 5)
        : Array.from(
            new Set([
              ...primaryCatalog.hobbies.slice(0, 3),
              ...secondaryCatalog.hobbies.slice(0, 3),
            ])
          ).slice(0, 5);

    const rawCareers =
      innerBird === outerBird
        ? primaryCatalog.careers
        : [...primaryCatalog.careers.slice(0, 6), ...secondaryCatalog.careers.slice(0, 4)];

    const careerDomains = rawCareers.slice(0, 10).map((c, idx) => ({
      domain: c.domain,
      alignmentScore: Math.max(78, 95 - idx * 2),
      skillBasis: c.skillBasis,
    }));

    const coreData: LockedCoreData = {
      engineVersion: 'EKASA-Core-2.3.0',
      calculatedAtIso: new Date().toISOString(),
      innerBird,
      outerBird,
      birdCombinationLabel,
      personalityTraits,
      leadership: {
        relationshipOriented,
        conceptDriven,
        taskOriented,
        objectDriven,
      },
      brainDominance,
      vak,
      learnerPattern,
      iaceq,
      dashaTimeline: inputs.astrology.dashaTimeline,
      numerology: inputs.astrology.numerology,
      hobbySkills,
      careerDomains,
      handwritingSignalSummary: {
        traits: hwEval.traits,
        pressureStyle: hwEval.pressureStyle,
        socialSpacing: hwEval.socialSpacing,
        emotionalOrientation: hwEval.emotionalOrientation,
      },
      astrologySummary: {
        sunSign: inputs.astrology.sunSign,
        moonSign: inputs.astrology.moonSign,
        ascendantSign: inputs.astrology.ascendantSign,
        nakshatra: inputs.astrology.nakshatra,
      },
      voiceSummary: {
        vocalProfileLabel: voiceEval.vocalProfileLabel,
        pitchHzMean: inputs.voice.pitchHzMean,
        pauseRatio: inputs.voice.pauseRatio,
        onsetRatePerSec: inputs.voice.onsetRatePerSec,
      },
      faceSummary: faceEval.zoneSummary,
      palmSummary: palmEval.chiromancySummary,
      appliedSkillVersions: {
        face: EKASA_SKILL_DEFINITIONS.face.version,
        palm: EKASA_SKILL_DEFINITIONS.palm.version,
        handwriting: EKASA_SKILL_DEFINITIONS.handwriting.version,
        astrology: EKASA_SKILL_DEFINITIONS.astrology.version,
        voice: EKASA_SKILL_DEFINITIONS.voice.version,
        chakra: EKASA_SKILL_DEFINITIONS.chakra.version,
      },
      chakraProvided: inputs.chakra.provided,
      ...(inputs.chakra.provided && inputs.chakra.centers
        ? { chakraCenters: inputs.chakra.centers }
        : {}),
    };

    const canonical = JSON.stringify({
      innerBird: coreData.innerBird,
      outerBird: coreData.outerBird,
      leadership: coreData.leadership,
      brainDominance: coreData.brainDominance,
      vak: coreData.vak,
      learnerPattern: coreData.learnerPattern,
      iaceq: coreData.iaceq,
      numerology: coreData.numerology,
      personalityTraits: coreData.personalityTraits,
      careerDomains: coreData.careerDomains.map((d) => d.domain),
      faceSummary: coreData.faceSummary,
      palmSummary: coreData.palmSummary,
    });

    const integrityHash = crypto.createHash('sha256').update(canonical).digest('hex');

    return { coreData, integrityHash };
  }
}

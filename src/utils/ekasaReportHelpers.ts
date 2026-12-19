import type {
  BrainDominanceProfile,
  ClientAssessment,
  DashaPeriod,
  LearnerPatternProfile,
  LearnerPatternType,
  LockedCoreData,
  PhrasedReportSections,
  SkillId,
  VakLearningProfile,
} from '../types/ekasa.ts';

export function formatStrengthText(text: string): string {
  if (!text) return text;
  return text
    .replace(/\bIACEQ\b/g, 'IACES')
    .replace(/\bAnalytical Quotient\b/gi, 'Intellectual Strength')
    .replace(/\bAdversity Quotient\b/gi, 'Adversity Strength')
    .replace(/\bCreative Quotient\b/gi, 'Creative Strength')
    .replace(/\bEmotional Quotient\b/gi, 'Emotional Strength')
    .replace(/\bEmotional Intelligence\b/gi, 'Emotional Strength')
    .replace(/\badversity quotient\b/gi, 'Adversity Strength')
    .replace(/\bcreative quotient\b/gi, 'Creative Strength')
    .replace(/\banalytical IQ index\b/gi, 'Intellectual Strength (IS) index')
    .replace(/\bquotient\b/gi, 'strength')
    .replace(/\bQuotients\b/g, 'Strengths')
    .replace(/\bQuotient\b/g, 'Strength')
    .replace(/\bIQ\b/g, 'IS')
    .replace(/\bAQ\b/g, 'AS')
    .replace(/\bCQ\b/g, 'CS')
    .replace(/\bEQ\b/g, 'ES');
}

export function resolveBrainDominance(coreData: LockedCoreData): BrainDominanceProfile {
  const buildFallbackContributions = (baseL: number, baseR: number) => {
    return [
      {
        skill: 'Face Physiognomy',
        leftPct: baseL,
        rightPct: baseR,
        observedCue: coreData.faceSummary || 'Facial zones & eye expression',
      },
      {
        skill: 'Palm Chiromancy',
        leftPct: baseL,
        rightPct: baseR,
        observedCue: coreData.palmSummary || 'Hand element, head line & mount',
      },
      {
        skill: 'Handwriting Graphology',
        leftPct: baseL,
        rightPct: baseR,
        observedCue: `${coreData.handwritingSignalSummary.pressureStyle}; ${coreData.handwritingSignalSummary.emotionalOrientation}`,
      },
      {
        skill: 'Vedic Astrology',
        leftPct: baseL,
        rightPct: baseR,
        observedCue: `Sun ${coreData.astrologySummary.sunSign} · Moon ${coreData.astrologySummary.moonSign} · Lagna ${coreData.astrologySummary.ascendantSign}`,
      },
      {
        skill: 'Voice Acoustics',
        leftPct: baseL,
        rightPct: baseR,
        observedCue: `${coreData.voiceSummary.vocalProfileLabel} (${coreData.voiceSummary.pitchHzMean} Hz)`,
      },
    ];
  };

  if (coreData.brainDominance) {
    const lPct = coreData.brainDominance.leftBrainPct;
    const rPct = coreData.brainDominance.rightBrainPct;
    return {
      ...coreData.brainDominance,
      primaryQuadrant: formatStrengthText(coreData.brainDominance.primaryQuadrant),
      secondaryQuadrant: formatStrengthText(coreData.brainDominance.secondaryQuadrant),
      skillContributions:
        coreData.brainDominance.skillContributions && coreData.brainDominance.skillContributions.length > 0
          ? coreData.brainDominance.skillContributions
          : buildFallbackContributions(lPct, rPct),
    };
  }

  const rawAnalyticalLeft = Math.max(
    10,
    coreData.leadership.objectDriven * 1.05 + Math.max(0, coreData.iaceq.iq - 55) * 0.6
  );
  const rawSequentialLeft = Math.max(
    10,
    coreData.leadership.taskOriented * 1.05 + Math.max(0, coreData.iaceq.aq - 55) * 0.6
  );
  const rawConceptualRight = Math.max(
    10,
    coreData.leadership.conceptDriven * 1.05 + Math.max(0, coreData.iaceq.cq - 55) * 0.6
  );
  const rawRelationalRight = Math.max(
    10,
    coreData.leadership.relationshipOriented * 1.05 + Math.max(0, coreData.iaceq.eq - 55) * 0.6
  );
  const sum = rawAnalyticalLeft + rawSequentialLeft + rawConceptualRight + rawRelationalRight;

  const analyticalLeft = Math.round((rawAnalyticalLeft / sum) * 100);
  const sequentialLeft = Math.round((rawSequentialLeft / sum) * 100);
  const conceptualRight = Math.round((rawConceptualRight / sum) * 100);
  const relationalRight = Math.max(1, 100 - analyticalLeft - sequentialLeft - conceptualRight);

  const leftBrainPct = analyticalLeft + sequentialLeft;
  const rightBrainPct = conceptualRight + relationalRight;
  const dominantHemisphere: BrainDominanceProfile['dominantHemisphere'] =
    leftBrainPct >= 54
      ? 'Left-Brain Dominant'
      : rightBrainPct >= 54
        ? 'Right-Brain Dominant'
        : 'Whole-Brain Balanced';

  const ranked = [
    { label: 'Upper Left (Analytical · IS)', score: analyticalLeft },
    { label: 'Lower Left (Sequential · AS)', score: sequentialLeft },
    { label: 'Upper Right (Conceptual · CS)', score: conceptualRight },
    { label: 'Lower Right (Interpersonal · ES)', score: relationalRight },
  ].sort((a, b) => b.score - a.score);

  return {
    leftBrainPct,
    rightBrainPct,
    dominantHemisphere,
    primaryQuadrant: ranked[0].label,
    secondaryQuadrant: ranked[1].label,
    quadrants: {
      analyticalLeft,
      sequentialLeft,
      conceptualRight,
      relationalRight,
    },
    skillContributions: buildFallbackContributions(leftBrainPct, rightBrainPct),
    skillBasis: `Grounded in ${coreData.birdCombinationLabel} temperament, Leadership distribution, Face/Palm/Graphology/Astrology/Voice inputs, and IACES Strength scores.`,
  };
}

export function resolveVakProfile(coreData: LockedCoreData): VakLearningProfile {
  if (coreData.vak) {
    return coreData.vak;
  }

  const rawVisual =
    26 +
    (coreData.iaceq.iq - 55) * 0.45 +
    (coreData.iaceq.cq - 55) * 0.35 +
    coreData.leadership.conceptDriven * 0.35;
  const rawAuditory =
    24 +
    (coreData.iaceq.eq - 55) * 0.4 +
    (coreData.iaceq.iq - 55) * 0.3 +
    coreData.leadership.relationshipOriented * 0.3 +
    (coreData.voiceSummary.pauseRatio >= 0.2 ? 7 : 3);
  const rawKinesthetic =
    24 +
    (coreData.iaceq.aq - 55) * 0.45 +
    coreData.leadership.taskOriented * 0.4 +
    coreData.leadership.objectDriven * 0.25;

  const total = rawVisual + rawAuditory + rawKinesthetic;
  let visualPct = Math.max(20, Math.round((rawVisual / total) * 100));
  let auditoryPct = Math.max(20, Math.round((rawAuditory / total) * 100));
  const kinestheticPct = Math.max(20, 100 - visualPct - auditoryPct);
  const sum = visualPct + auditoryPct + kinestheticPct;
  if (sum !== 100) visualPct += 100 - sum;

  const ranked = (
    [
      { key: 'Visual' as const, pct: visualPct },
      { key: 'Auditory' as const, pct: auditoryPct },
      { key: 'Kinesthetic' as const, pct: kinestheticPct },
    ]
  ).sort((a, b) => b.pct - a.pct);

  return {
    visualPct,
    auditoryPct,
    kinestheticPct,
    primaryModality: ranked[0].key,
    secondaryModality: ranked[1].key,
    simultaneousProfileLabel: `Simultaneous Tri-Modal VAK (${ranked[0].key}-Led · Visual + Auditory + Kinesthetic)`,
    skillBasis: `Synthesized from Face, Palm, Graphology, Voice (${coreData.voiceSummary.vocalProfileLabel.toLowerCase()}), and IACES Strength balance.`,
  };
}

export function resolveLearnerPattern(coreData: LockedCoreData): LearnerPatternProfile {
  if (coreData.learnerPattern) {
    return coreData.learnerPattern;
  }

  const brain = resolveBrainDominance(coreData);
  const vak = resolveVakProfile(coreData);

  let rawCognitive =
    brain.quadrants.analyticalLeft * 0.9 +
    Math.max(0, coreData.iaceq.iq - 55) * 0.8 +
    coreData.leadership.objectDriven * 0.6;
  let rawAffective =
    brain.quadrants.relationalRight * 0.9 +
    Math.max(0, coreData.iaceq.eq - 55) * 0.8 +
    coreData.leadership.relationshipOriented * 0.6;
  let rawReflective =
    (coreData.voiceSummary.pauseRatio >= 0.25 ? 16 : 8) +
    (coreData.innerBird === 'Owl' || coreData.innerBird === 'Dove' ? 14 : 6) +
    Math.max(0, coreData.iaceq.iq - 60) * 0.35 +
    Math.max(0, coreData.iaceq.eq - 60) * 0.35;

  const brainBalance = Math.max(0, 22 - Math.abs(brain.leftBrainPct - brain.rightBrainPct)) * 1.4;
  const vakSpread =
    Math.max(vak.visualPct, vak.auditoryPct, vak.kinestheticPct) -
    Math.min(vak.visualPct, vak.auditoryPct, vak.kinestheticPct);
  const vakBalance = Math.max(0, 24 - vakSpread) * 1.1;
  let rawIntegrative =
    brainBalance +
    vakBalance +
    coreData.leadership.conceptDriven * 0.65 +
    (coreData.innerBird !== coreData.outerBird ? 12 : 4);

  if (coreData.innerBird === 'Owl' || coreData.outerBird === 'Owl') rawCognitive += 10;
  if (coreData.innerBird === 'Eagle' || coreData.outerBird === 'Eagle') rawCognitive += 6;
  if (coreData.innerBird === 'Dove' || coreData.outerBird === 'Dove') rawAffective += 10;
  if (coreData.innerBird === 'Peacock' || coreData.outerBird === 'Peacock') {
    rawAffective += 6;
    rawIntegrative += 8;
  }

  const sum = rawCognitive + rawAffective + rawReflective + rawIntegrative;
  const cognitive = Math.round((rawCognitive / sum) * 100);
  const affective = Math.round((rawAffective / sum) * 100);
  const reflective = Math.round((rawReflective / sum) * 100);
  const integrative = Math.max(1, 100 - cognitive - affective - reflective);

  const ranked: Array<{ type: LearnerPatternType; score: number }> = [
    { type: 'Cognitive Learner' as const, score: cognitive },
    { type: 'Affective Learner' as const, score: affective },
    { type: 'Reflective Learner' as const, score: reflective },
    { type: 'Integrative Learner' as const, score: integrative },
  ].sort((a, b) => b.score - a.score);

  return {
    primaryPattern: ranked[0].type,
    secondaryPattern: ranked[1].type,
    scores: {
      cognitive,
      affective,
      reflective,
      integrative,
    },
    skillBasis: `Computed from ${brain.dominantHemisphere}, tri-modal VAK (${vak.visualPct}% V / ${vak.auditoryPct}% A / ${vak.kinestheticPct}% K), and ${coreData.birdCombinationLabel} synthesis.`,
  };
}

export interface StructuredCounsellingPlan {
  currentDasha: DashaPeriod | null;
  openingQuestions: string[];
  keyStrengths: string[];
  growthFocus: {
    lowestStrengthLabel: string;
    lowestStrengthScore: number;
    coachingAngle: string;
  };
  actionPlan: Array<{
    horizon: 'Days 1–30' | 'Days 31–60' | 'Days 61–90';
    title: string;
    steps: string[];
  }>;
  formattedNotesText: string;
}

export function buildDeterministicPhrasing(
  clientName: string,
  coreData: LockedCoreData,
  notesBySkill?: Partial<Record<SkillId, string>>
): PhrasedReportSections {
  const faceDetail = coreData.faceSummary ? ` Face physiognomy reflects ${coreData.faceSummary}.` : '';
  const palmDetail = coreData.palmSummary ? ` Palm chiromancy indicates ${coreData.palmSummary}.` : '';
  const voiceDetail = ` Vocal acoustics register "${coreData.voiceSummary.vocalProfileLabel}" (${coreData.voiceSummary.pitchHzMean} Hz mean, pause ratio ${coreData.voiceSummary.pauseRatio}).`;
  const hwNote = notesBySkill?.handwriting?.trim();
  const hwExtra = hwNote
    ? ` Counsellor verification notes (${hwNote.replace(/\[[^\]]*Draft[^\]]*\]\s*/i, '').slice(0, 120)}) reinforce this pattern.`
    : '';

  const brain = resolveBrainDominance(coreData);
  const vak = resolveVakProfile(coreData);
  const learner = resolveLearnerPattern(coreData);

  return {
    leadershipSummary: `${clientName}'s leadership orientation is anchored at ${coreData.leadership.relationshipOriented}% Relationship-Oriented and ${coreData.leadership.conceptDriven}% Concept-Driven, supported by ${coreData.leadership.taskOriented}% Task-Oriented and ${coreData.leadership.objectDriven}% Object-Driven execution.${faceDetail}${voiceDetail}`,
    brainDominanceSummary: `${clientName} exhibits a ${brain.dominantHemisphere} signature (${brain.leftBrainPct}% Left Hemisphere · ${brain.rightBrainPct}% Right Hemisphere), led by ${brain.primaryQuadrant} and ${brain.secondaryQuadrant}. ${brain.skillBasis || ''}`,
    vakSummary: `${clientName} processes information through all three channels simultaneously — Visual (${vak.visualPct}%), Auditory (${vak.auditoryPct}%), and Kinesthetic (${vak.kinestheticPct}%) — with ${vak.primaryModality} leading alongside active ${vak.secondaryModality} engagement. ${vak.skillBasis}`,
    learnerPatternSummary: `${clientName}'s primary classification is ${learner.primaryPattern} (${learner.scores[learner.primaryPattern === 'Cognitive Learner' ? 'cognitive' : learner.primaryPattern === 'Affective Learner' ? 'affective' : learner.primaryPattern === 'Reflective Learner' ? 'reflective' : 'integrative']}%), supported by ${learner.secondaryPattern}. ${learner.skillBasis}`,
    iaceqExplanations: {
      iq: `${clientName} records an Intellectual Strength (IS) index of ${coreData.iaceq.iq}/100, synthesizing sidereal ${coreData.astrologySummary.sunSign} and ${coreData.astrologySummary.ascendantSign} focus with clear structured reasoning across multi-factor decisions.`,
      aq: `${clientName} holds an Adversity Strength (AS) of ${coreData.iaceq.aq}/100, demonstrating steady composure under challenge shaped by ${coreData.astrologySummary.moonSign} emotional regulation and ${coreData.voiceSummary.vocalProfileLabel.toLowerCase()} vocal pacing.`,
      cq: `${clientName} achieves a Creative Strength (CS) of ${coreData.iaceq.cq}/100, uniting ${coreData.numerology.coreArchetype.toLowerCase()} imagination with expressive multi-modal observation across human-centered environments.`,
      eq: `${clientName} scores ${coreData.iaceq.eq}/100 in Emotional Strength (ES), reflecting grounded empathy, interpersonal attunement, and relational steadiness aligned with ${coreData.astrologySummary.nakshatra} Nakshatra sensitivities.`,
    },
    numerologyBehavior: `With Birth Number ${coreData.numerology.birthNumber} and Life Path Number ${coreData.numerology.lifePathNumber}, ${clientName} embodies ${coreData.numerology.coreArchetype.toLowerCase()}. Strengths such as ${coreData.numerology.strengths.slice(0, 2).join(' and ')} pair naturally with mindful growth around ${coreData.numerology.challenges[0] || 'self-pacing'}.${palmDetail}`,
    handwritingParagraph: `${clientName}'s graphology sample demonstrates ${coreData.handwritingSignalSummary.pressureStyle}, ${coreData.handwritingSignalSummary.socialSpacing}, and ${coreData.handwritingSignalSummary.emotionalOrientation}, aligning with core indicators of ${coreData.handwritingSignalSummary.traits.slice(0, 3).join(', ') || 'steady personal clarity'}.${hwExtra} Combined with ${coreData.astrologySummary.sunSign} solar direction and ${coreData.voiceSummary.vocalProfileLabel.toLowerCase()} delivery, these verified observations reflect dependable personal integrity and consistent follow-through.`,
    careerRationales: coreData.careerDomains.map((c) => ({
      domain: c.domain,
      rationale: `${c.skillBasis} (${c.alignmentScore}% alignment with ${clientName}'s verified Face, Palm, Graphology, Astrology & Voice profile).`,
    })),
    chakraNarrative: coreData.chakraProvided
      ? `Genius Insights Chakra measurements verified across ${coreData.chakraCenters?.length || 7} energetic centers and integrated into Section 13.`
      : 'Chakra energetic measurements pending upload; final energetic section awaits Genius Insights scan integration.',
    phrasedAtIso: new Date().toISOString(),
    modelUsed: 'EKASA-Deterministic-Rulebook',
    phrasingMode: 'deterministic',
  };
}

export function buildCounsellingSessionPlan(
  assessment: ClientAssessment,
  coreData: LockedCoreData
): StructuredCounsellingPlan {
  const currentYear = new Date().getFullYear();
  const currentDasha =
    coreData.dashaTimeline.find(
      (d) => currentYear >= d.startYear && currentYear <= d.endYear
    ) ||
    coreData.dashaTimeline[0] ||
    null;

  const brain = resolveBrainDominance(coreData);
  const vak = resolveVakProfile(coreData);
  const learner = resolveLearnerPattern(coreData);

  const leadershipEntries = [
    { label: 'Relationship-Oriented', val: coreData.leadership.relationshipOriented },
    { label: 'Concept-Driven', val: coreData.leadership.conceptDriven },
    { label: 'Task-Oriented', val: coreData.leadership.taskOriented },
    { label: 'Object-Driven', val: coreData.leadership.objectDriven },
  ].sort((a, b) => b.val - a.val);

  const strengths = [
    {
      label: 'IS (Intellectual Strength)',
      score: coreData.iaceq.iq,
      angle: 'Introduce structured decision frameworks and weekly deep-work time blocks.',
    },
    {
      label: 'AS (Adversity Strength)',
      score: coreData.iaceq.aq,
      angle: 'Build stress-recovery rituals and incremental stretch challenges to strengthen resilience.',
    },
    {
      label: 'CS (Creative Strength)',
      score: coreData.iaceq.cq,
      angle: 'Protect unscheduled ideation windows and pair with an exploratory hobby.',
    },
    {
      label: 'ES (Emotional Strength)',
      score: coreData.iaceq.eq,
      angle: 'Practice reflective listening check-ins and explicit boundary articulation.',
    },
  ];
  const sortedByLowest = [...strengths].sort((a, b) => a.score - b.score);
  const lowestS = sortedByLowest[0];
  const highestS = sortedByLowest[sortedByLowest.length - 1];

  const topCareer1 = coreData.careerDomains[0]?.domain || 'Primary Advisory Track';
  const topCareer2 = coreData.careerDomains[1]?.domain || 'Secondary Specialization';
  const hobby1 = coreData.hobbySkills[0] || 'Mindful creative practice';
  const hobby2 = coreData.hobbySkills[1] || 'Reflective journaling';

  const openingQuestions = [
    `Your Four-Bird profile pairs Inner ${coreData.innerBird} with Outer ${coreData.outerBird} (${brain.dominantHemisphere}: ${brain.leftBrainPct}% Left / ${brain.rightBrainPct}% Right). Where do you feel most energized vs. drained in your current daily routine?`,
    `You learn simultaneously across Visual (${vak.visualPct}%), Auditory (${vak.auditoryPct}%), and Kinesthetic (${vak.kinestheticPct}%) modes as a ${learner.primaryPattern}. Which real-world environment helps you absorb new skills fastest?`,
    currentDasha
      ? `You are currently navigating your ${currentDasha.planet} Dasha window (${currentDasha.startYear}–${currentDasha.endYear}: ${currentDasha.theme}). Have recent decisions reflected this shift?`
      : `How have your energy rhythms evolved over the past 12 months?`,
    `Your highest IACES index is ${highestS.label} (${highestS.score}/100), while ${lowestS.label} (${lowestS.score}/100) has the highest growth upside. Which recurring situation tests your ${lowestS.label.split(' ')[0]} most?`,
  ];

  const keyStrengths = [
    `Core Bird Synthesis: ${coreData.birdCombinationLabel}`,
    `Brain Dominance: ${brain.dominantHemisphere} (${brain.leftBrainPct}% L / ${brain.rightBrainPct}% R) — ${brain.primaryQuadrant}`,
    `Simultaneous VAK: V ${vak.visualPct}% · A ${vak.auditoryPct}% · K ${vak.kinestheticPct}%`,
    `Learner Pattern: ${learner.primaryPattern} (${learner.secondaryPattern} secondary)`,
    `Lead Leadership Style: ${leadershipEntries[0].label} (${leadershipEntries[0].val}%) & ${leadershipEntries[1].label} (${leadershipEntries[1].val}%)`,
    `Top Career Alignment: ${topCareer1} (${coreData.careerDomains[0]?.alignmentScore ?? 90}%)`,
  ];

  const actionPlan: StructuredCounsellingPlan['actionPlan'] = [
    {
      horizon: 'Days 1–30',
      title: 'Daily Rhythm & IACES Strength Balance',
      steps: [
        `Anchor ${lowestS.label} growth: ${lowestS.angle}`,
        `Combine ${vak.primaryModality} and ${vak.secondaryModality} study cues suited for a ${learner.primaryPattern}.`,
        `Integrate "${hobby1}" twice weekly to recharge your ${coreData.innerBird} core temperament.`,
      ],
    },
    {
      horizon: 'Days 31–60',
      title: 'Career & Skill Positioning',
      steps: [
        `Evaluate projects aligned with ${topCareer1} and ${topCareer2}.`,
        `Leverage your ${leadershipEntries[0].label} strength (${leadershipEntries[0].val}%) in key stakeholder collaborations.`,
      ],
    },
    {
      horizon: 'Days 61–90',
      title: 'Dasha Alignment & Check-In',
      steps: [
        currentDasha
          ? `Apply ${currentDasha.planet} guidance: ${currentDasha.focusGuidance}`
          : `Review progress on your personal mindfulness and goal milestones.`,
        `Pair "${hobby2}" with a 90-day counselling follow-up review.`,
      ],
    },
  ];

  const formattedNotesText = [
    `=== EKASA COUNSELLING BRIEF (${assessment.clientName} · ${coreData.birdCombinationLabel}) ===`,
    `Brain Dominance: ${brain.dominantHemisphere} (${brain.leftBrainPct}% L / ${brain.rightBrainPct}% R)`,
    `Simultaneous VAK: Visual ${vak.visualPct}% · Auditory ${vak.auditoryPct}% · Kinesthetic ${vak.kinestheticPct}%`,
    `Learner Pattern: ${learner.primaryPattern} (Secondary: ${learner.secondaryPattern})`,
    `Active Dasha Window: ${
      currentDasha
        ? `${currentDasha.planet} (${currentDasha.startYear}–${currentDasha.endYear}) — ${currentDasha.theme}`
        : 'N/A'
    }`,
    `Primary Growth Lever: ${lowestS.label} (${lowestS.score}/100) — ${lowestS.angle}`,
    ``,
    `1. KEY TALKING POINTS:`,
    ...openingQuestions.map((q, i) => `   ${i + 1}) ${q}`),
    ``,
    `2. 30-60-90 DAY CLIENT ACTION PLAN:`,
    ...actionPlan.map(
      (p) => `   [${p.horizon}: ${p.title}]\n${p.steps.map((s) => `   - ${s}`).join('\n')}`
    ),
  ].join('\n');

  return {
    currentDasha,
    openingQuestions,
    keyStrengths,
    growthFocus: {
      lowestStrengthLabel: lowestS.label,
      lowestStrengthScore: lowestS.score,
      coachingAngle: lowestS.angle,
    },
    actionPlan,
    formattedNotesText,
  };
}

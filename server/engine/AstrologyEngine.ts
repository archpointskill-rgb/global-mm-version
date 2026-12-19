import type {
  AstrologyData,
  BirdType,
  DashaPeriod,
  NumerologyProfile,
} from '../../src/types/ekasa.ts';

const ZODIAC_SIGNS = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
] as const;

const NAKSHATRAS = [
  { name: 'Ashwini', lord: 'Ketu' },
  { name: 'Bharani', lord: 'Venus' },
  { name: 'Krittika', lord: 'Sun' },
  { name: 'Rohini', lord: 'Moon' },
  { name: 'Mrigashira', lord: 'Mars' },
  { name: 'Ardra', lord: 'Rahu' },
  { name: 'Punarvasu', lord: 'Jupiter' },
  { name: 'Pushya', lord: 'Saturn' },
  { name: 'Ashlesha', lord: 'Mercury' },
  { name: 'Magha', lord: 'Ketu' },
  { name: 'Purva Phalguni', lord: 'Venus' },
  { name: 'Uttara Phalguni', lord: 'Sun' },
  { name: 'Hasta', lord: 'Moon' },
  { name: 'Chitra', lord: 'Mars' },
  { name: 'Swati', lord: 'Rahu' },
  { name: 'Vishakha', lord: 'Jupiter' },
  { name: 'Anuradha', lord: 'Saturn' },
  { name: 'Jyeshtha', lord: 'Mercury' },
  { name: 'Mula', lord: 'Ketu' },
  { name: 'Purva Ashadha', lord: 'Venus' },
  { name: 'Uttara Ashadha', lord: 'Sun' },
  { name: 'Shravana', lord: 'Moon' },
  { name: 'Dhanishta', lord: 'Mars' },
  { name: 'Shatabhisha', lord: 'Rahu' },
  { name: 'Purva Bhadrapada', lord: 'Jupiter' },
  { name: 'Uttara Bhadrapada', lord: 'Saturn' },
  { name: 'Revati', lord: 'Mercury' },
] as const;

const VIMSHOTTARI_ORDER: Array<{ planet: string; years: number; theme: string; guidance: string }> = [
  { planet: 'Ketu', years: 7, theme: 'Detachment & Inner Clarity', guidance: 'Prioritize spiritual grounding, focused research, and deliberate boundaries.' },
  { planet: 'Venus', years: 20, theme: 'Harmony, Creativity & Relationships', guidance: 'Cultivate aesthetic expression, diplomacy, and balanced partnerships.' },
  { planet: 'Sun', years: 6, theme: 'Identity, Authority & Recognition', guidance: 'Step into visible leadership while maintaining humility and vitality.' },
  { planet: 'Moon', years: 10, theme: 'Emotional Intelligence & Empathy', guidance: 'Channel intuition into nurturing relationships and reflective stability.' },
  { planet: 'Mars', years: 7, theme: 'Drive, Courage & Execution', guidance: 'Direct competitive energy into structured milestones and physical discipline.' },
  { planet: 'Rahu', years: 18, theme: 'Ambition, Expansion & Unconventional Growth', guidance: 'Leverage innovation and adaptability while keeping ethical anchors clear.' },
  { planet: 'Jupiter', years: 16, theme: 'Wisdom, Mentorship & Ethical Expansion', guidance: 'Focus on teaching, higher learning, advisory leadership, and long-term vision.' },
  { planet: 'Saturn', years: 19, theme: 'Discipline, Structure & Mastery', guidance: 'Commit to patient craftsmanship, systemic reliability, and enduring foundations.' },
  { planet: 'Mercury', years: 17, theme: 'Communication, Commerce & Analysis', guidance: 'Refine analytical writing, strategic networking, and adaptable problem solving.' },
];

const NUMEROLOGY_TABLE: Record<
  number,
  {
    archetype: string;
    strengths: string[];
    challenges: string[];
    luckyNumbers: number[];
    luckyAlphabets: string[];
    luckyColors: string[];
    luckyDays: string[];
  }
> = {
  1: {
    archetype: 'Independent Pioneer & Originator',
    strengths: ['Self-starting initiative', 'Clear directional conviction', 'Courage under ambiguity'],
    challenges: ['Impatience with slower consensus', 'Guarding against rigid autonomy'],
    luckyNumbers: [1, 3, 5, 9],
    luckyAlphabets: ['A', 'I', 'J', 'Q', 'Y'],
    luckyColors: ['Gold', 'Warm Saffron', 'Ivory'],
    luckyDays: ['Sunday', 'Thursday'],
  },
  2: {
    archetype: 'Diplomatic Harmonizer & Intuitive Counselor',
    strengths: ['Deep emotional attunement', 'Consensus building', 'Patient active listening'],
    challenges: ['Over-absorbing others’ tension', 'Hesitating during sharp conflict'],
    luckyNumbers: [2, 6, 7, 9],
    luckyAlphabets: ['B', 'K', 'R'],
    luckyColors: ['Pearl White', 'Soft Mint', 'Silver'],
    luckyDays: ['Monday', 'Friday'],
  },
  3: {
    archetype: 'Expressive Communicator & Creative Catalyst',
    strengths: ['Articulate storytelling', 'Optimistic social warmth', 'Conceptual synthesis'],
    challenges: ['Scattered attention across hobbies', 'Sensitivity to unappreciative environments'],
    luckyNumbers: [3, 6, 9],
    luckyAlphabets: ['C', 'G', 'L', 'S'],
    luckyColors: ['Amber Yellow', 'Royal Indigo', 'Cream'],
    luckyDays: ['Thursday', 'Tuesday'],
  },
  4: {
    archetype: 'Methodical Architect & Dependable Builder',
    strengths: ['Systems precision', 'Practical follow-through', 'Unwavering loyalty'],
    challenges: ['Over-indexing on predictability', 'Resistance to abrupt pivots'],
    luckyNumbers: [4, 5, 6, 8],
    luckyAlphabets: ['D', 'M', 'T'],
    luckyColors: ['Slate Blue', 'Charcoal', 'Earth Olive'],
    luckyDays: ['Saturday', 'Wednesday'],
  },
  5: {
    archetype: 'Adaptive Strategist & Versatile Explorer',
    strengths: ['Rapid situational learning', 'Persuasive agility', 'Resourceful problem solving'],
    challenges: ['Restlessness in repetitive routines', 'Over-committing across projects'],
    luckyNumbers: [1, 5, 6],
    luckyAlphabets: ['E', 'H', 'N', 'X'],
    luckyColors: ['Emerald', 'Crisp White', 'Turquoise'],
    luckyDays: ['Wednesday', 'Friday'],
  },
  6: {
    archetype: 'Nurturing Steward & Aesthetic Harmonist',
    strengths: ['Responsible caretaking', 'Refined taste and balance', 'Trust-centered leadership'],
    challenges: ['Perfectionism in relationships', 'Difficulty saying no to dependents'],
    luckyNumbers: [2, 3, 6, 9],
    luckyAlphabets: ['U', 'V', 'W'],
    luckyColors: ['Rose Quartz', 'Sky Blue', 'Ivory'],
    luckyDays: ['Friday', 'Monday'],
  },
  7: {
    archetype: 'Reflective Analyst & Truth Seeker',
    strengths: ['Deep pattern recognition', 'Calm introspective judgment', 'Research rigor'],
    challenges: ['Emotional reserve under stress', 'Over-analyzing interpersonal cues'],
    luckyNumbers: [2, 7, 9],
    luckyAlphabets: ['O', 'Z'],
    luckyColors: ['Seafoam', 'Deep Teal', 'Pale Grey'],
    luckyDays: ['Monday', 'Thursday'],
  },
  8: {
    archetype: 'Executive Organizer & Stewardship Strategist',
    strengths: ['Operational scale thinking', 'Resilience under pressure', 'Fairness and accountability'],
    challenges: ['Carrying excessive responsibility alone', 'Balancing warmth with authority'],
    luckyNumbers: [4, 5, 8],
    luckyAlphabets: ['F', 'P'],
    luckyColors: ['Navy Blue', 'Graphite', 'Forest Green'],
    luckyDays: ['Saturday', 'Wednesday'],
  },
  9: {
    archetype: 'Compassionate Humanitarian & Integrative Mentor',
    strengths: ['Broad empathetic perspective', 'Service-oriented purpose', 'Generous emotional poise'],
    challenges: ['Letting go of past disappointments', 'Maintaining firm personal boundaries'],
    luckyNumbers: [1, 3, 6, 9],
    luckyAlphabets: ['A', 'I', 'R'],
    luckyColors: ['Coral', 'Warm Crimson', 'Cream'],
    luckyDays: ['Tuesday', 'Thursday'],
  },
};

export interface BirthInput {
  birthDate: string; // YYYY-MM-DD
  birthTime: string; // HH:MM
  latitude: number;
  longitude: number;
  timezoneOffset: number;
}

export class AstrologyEngine {
  private static normalizeDeg(deg: number): number {
    const r = deg % 360;
    return r < 0 ? r + 360 : r;
  }

  private static degToRad(deg: number): number {
    return (deg * Math.PI) / 180;
  }

  private static radToDeg(rad: number): number {
    return (rad * 180) / Math.PI;
  }

  private static reduceDigit(n: number): number {
    let val = Math.abs(Math.floor(n));
    while (val > 9) {
      let sum = 0;
      for (const ch of String(val)) {
        sum += Number(ch);
      }
      val = sum;
    }
    return val === 0 ? 9 : val;
  }

  public static computeJulianDay(
    year: number,
    month: number,
    day: number,
    utcHourDecimal: number
  ): number {
    let y = year;
    let m = month;
    if (m <= 2) {
      y -= 1;
      m += 12;
    }
    const a = Math.floor(y / 100);
    const b = 2 - a + Math.floor(a / 4);
    return (
      Math.floor(365.25 * (y + 4716)) +
      Math.floor(30.6001 * (m + 1)) +
      day +
      utcHourDecimal / 24 +
      b -
      1524.5
    );
  }

  public static computeNumerology(birthDate: string): NumerologyProfile {
    const [yearStr, monthStr, dayStr] = birthDate.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);

    const birthNumber = this.reduceDigit(day);
    const allDigitsSum = `${yearStr}${monthStr}${dayStr}`
      .split('')
      .reduce((acc, c) => acc + Number(c), 0);
    const lifePathNumber = this.reduceDigit(allDigitsSum);

    const birthEntry = NUMEROLOGY_TABLE[birthNumber];
    const lifeEntry = NUMEROLOGY_TABLE[lifePathNumber];

    const luckyNumbers = Array.from(
      new Set([...birthEntry.luckyNumbers, ...lifeEntry.luckyNumbers])
    ).sort((a, b) => a - b);

    const luckyAlphabets = Array.from(
      new Set([...birthEntry.luckyAlphabets, ...lifeEntry.luckyAlphabets])
    ).slice(0, 6);

    const luckyColors = Array.from(
      new Set([...birthEntry.luckyColors, ...lifeEntry.luckyColors])
    ).slice(0, 4);

    const luckyDays = Array.from(
      new Set([...birthEntry.luckyDays, ...lifeEntry.luckyDays])
    ).slice(0, 3);

    const strengths = Array.from(
      new Set([...birthEntry.strengths, ...lifeEntry.strengths])
    ).slice(0, 5);

    const challenges = Array.from(
      new Set([...birthEntry.challenges, ...lifeEntry.challenges])
    ).slice(0, 4);

    return {
      birthNumber,
      lifePathNumber,
      strengths,
      challenges,
      luckyNumbers,
      luckyAlphabets,
      luckyColors,
      luckyDays,
      coreArchetype: `${birthEntry.archetype} / ${lifeEntry.archetype}`,
    };
  }

  public static calculateChart(input: BirthInput): AstrologyData {
    const [yearStr, monthStr, dayStr] = input.birthDate.split('-');
    const [hourStr, minStr] = input.birthTime.split(':');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    const localHour = Number(hourStr) + Number(minStr) / 60;
    const utcHour = localHour - input.timezoneOffset;

    const jd = this.computeJulianDay(year, month, day, utcHour);
    const t = (jd - 2451545.0) / 36525.0;

    // Lahiri Ayanamsa (Chitra Paksha approximation)
    const ayanamsa = 23.85472 + 1.396971 * t;

    // Solar mean longitude & anomaly (Meeus)
    const l0 = this.normalizeDeg(280.46646 + 36000.76983 * t + 0.0003032 * t * t);
    const mSun = this.normalizeDeg(357.52911 + 35999.05029 * t - 0.0001537 * t * t);
    const mSunRad = this.degToRad(mSun);
    const sunEqCenter =
      (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(mSunRad) +
      (0.019993 - 0.000101 * t) * Math.sin(2 * mSunRad) +
      0.000289 * Math.sin(3 * mSunRad);
    const sunTropical = this.normalizeDeg(l0 + sunEqCenter);
    const sunSidereal = this.normalizeDeg(sunTropical - ayanamsa);

    // Lunar longitude (Meeus simplified high-precision)
    const lp = this.normalizeDeg(218.3164477 + 481267.88123421 * t);
    const dMoon = this.normalizeDeg(297.8501921 + 445267.1114034 * t);
    const mMoon = this.normalizeDeg(134.9633964 + 477198.8675055 * t);
    const fMoon = this.normalizeDeg(93.272095 + 483202.0175233 * t);

    const moonCorr =
      6.288774 * Math.sin(this.degToRad(mMoon)) +
      1.274027 * Math.sin(this.degToRad(2 * dMoon - mMoon)) +
      0.658314 * Math.sin(this.degToRad(2 * dMoon)) +
      0.213618 * Math.sin(this.degToRad(2 * mMoon)) -
      0.185116 * Math.sin(this.degToRad(mSun)) -
      0.114332 * Math.sin(this.degToRad(2 * fMoon));

    const moonTropical = this.normalizeDeg(lp + moonCorr);
    const moonSidereal = this.normalizeDeg(moonTropical - ayanamsa);

    // Mean lunar nodes & outer planets (deterministic orbital approximations)
    const rahuTropical = this.normalizeDeg(125.04452 - 1934.136261 * t);
    const rahuSidereal = this.normalizeDeg(rahuTropical - ayanamsa);
    const ketuSidereal = this.normalizeDeg(rahuSidereal + 180);

    const mercurySidereal = this.normalizeDeg(
      252.2509 + 149472.6746 * t + 18.0 * Math.sin(this.degToRad(174.79 + 149472.5 * t)) - ayanamsa
    );
    const venusSidereal = this.normalizeDeg(
      181.9798 + 58517.8157 * t + 38.0 * Math.sin(this.degToRad(50.4 + 58517.8 * t)) - ayanamsa
    );
    const marsSidereal = this.normalizeDeg(
      355.433 + 19140.2993 * t + 10.69 * Math.sin(this.degToRad(19.37 + 19140.3 * t)) - ayanamsa
    );
    const jupiterSidereal = this.normalizeDeg(
      34.3515 + 3034.9057 * t + 5.55 * Math.sin(this.degToRad(20.02 + 3034.9 * t)) - ayanamsa
    );
    const saturnSidereal = this.normalizeDeg(
      50.0774 + 1222.1138 * t + 6.4 * Math.sin(this.degToRad(317.02 + 1222.1 * t)) - ayanamsa
    );

    // Greenwich Mean Sidereal Time & Local Sidereal Time for Ascendant
    const gmst = this.normalizeDeg(
      280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * t * t
    );
    const lstDeg = this.normalizeDeg(gmst + input.longitude);
    const lstRad = this.degToRad(lstDeg);
    const epsRad = this.degToRad(23.439291 - 0.0130042 * t);
    const latRad = this.degToRad(input.latitude);

    const ascRad = Math.atan2(
      Math.cos(lstRad),
      -(Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad))
    );
    const ascTropical = this.normalizeDeg(this.radToDeg(ascRad));
    const ascSidereal = this.normalizeDeg(ascTropical - ayanamsa);

    const toSign = (deg: number) => ZODIAC_SIGNS[Math.floor(deg / 30) % 12];
    const toDegreeInSign = (deg: number) => Number((deg % 30).toFixed(2));

    // Nakshatra from Sidereal Moon (27 nakshatras, each 13°20' = 13.333333°)
    const nakshatraSpan = 360 / 27;
    const nakIndex = Math.floor(moonSidereal / nakshatraSpan) % 27;
    const nakshatra = NAKSHATRAS[nakIndex];
    const posInNak = moonSidereal - nakIndex * nakshatraSpan;
    const nakshatraPada = Math.min(4, Math.floor(posInNak / (nakshatraSpan / 4)) + 1);
    const remainingFraction = 1 - posInNak / nakshatraSpan;

    // Vimshottari Dasha 0-80 year timeline
    const startOrderIdx = VIMSHOTTARI_ORDER.findIndex((d) => d.planet === nakshatra.lord);
    const dashaTimeline: DashaPeriod[] = [];
    let currentAge = 0;

    for (let i = 0; i < 9 && currentAge < 80; i++) {
      const entry = VIMSHOTTARI_ORDER[(startOrderIdx + i) % 9];
      const duration = i === 0 ? entry.years * remainingFraction : entry.years;
      const startAge = Number(currentAge.toFixed(1));
      const endAge = Number(Math.min(80, currentAge + duration).toFixed(1));
      dashaTimeline.push({
        planet: entry.planet,
        startAge,
        endAge,
        startYear: Math.round(year + startAge),
        endYear: Math.round(year + endAge),
        theme: entry.theme,
        focusGuidance: entry.guidance,
      });
      currentAge += duration;
    }

    const numerology = this.computeNumerology(input.birthDate);
    const moonSign = toSign(moonSidereal);
    const sunSign = toSign(sunSidereal);
    const ascendantSign = toSign(ascSidereal);

    const primaryTemperamentSignal = this.mapSignToBird(moonSign, ascendantSign);

    return {
      sunSign,
      moonSign,
      ascendantSign,
      nakshatra: nakshatra.name,
      nakshatraPada,
      planetaryPositions: [
        { body: 'Sun', sign: sunSign, degree: toDegreeInSign(sunSidereal) },
        { body: 'Moon', sign: moonSign, degree: toDegreeInSign(moonSidereal) },
        { body: 'Ascendant', sign: ascendantSign, degree: toDegreeInSign(ascSidereal) },
        { body: 'Mercury', sign: toSign(mercurySidereal), degree: toDegreeInSign(mercurySidereal) },
        { body: 'Venus', sign: toSign(venusSidereal), degree: toDegreeInSign(venusSidereal) },
        { body: 'Mars', sign: toSign(marsSidereal), degree: toDegreeInSign(marsSidereal) },
        { body: 'Jupiter', sign: toSign(jupiterSidereal), degree: toDegreeInSign(jupiterSidereal) },
        { body: 'Saturn', sign: toSign(saturnSidereal), degree: toDegreeInSign(saturnSidereal) },
        { body: 'Rahu', sign: toSign(rahuSidereal), degree: toDegreeInSign(rahuSidereal) },
        { body: 'Ketu', sign: toSign(ketuSidereal), degree: toDegreeInSign(ketuSidereal) },
      ],
      dashaTimeline,
      numerology,
      primaryTemperamentSignal,
    };
  }

  private static mapSignToBird(moonSign: string, ascendantSign: string): BirdType {
    const waterSigns = new Set(['Cancer', 'Scorpio', 'Pisces']);
    const fireSigns = new Set(['Aries', 'Leo', 'Sagittarius']);
    const earthSigns = new Set(['Taurus', 'Virgo', 'Capricorn']);

    if (waterSigns.has(moonSign) || waterSigns.has(ascendantSign)) {
      return 'Dove';
    }
    if (fireSigns.has(moonSign)) {
      return 'Eagle';
    }
    if (earthSigns.has(moonSign)) {
      return 'Owl';
    }
    return 'Peacock';
  }
}

import type { ChakraData } from '../../src/types/ekasa.ts';

const CHAKRA_CENTERS = [
  { key: 'root', name: 'Root (Muladhara)' },
  { key: 'sacral', name: 'Sacral (Svadhisthana)' },
  { key: 'solar', name: 'Solar Plexus (Manipura)' },
  { key: 'heart', name: 'Heart (Anahata)' },
  { key: 'throat', name: 'Throat (Vishuddha)' },
  { key: 'third_eye', name: 'Third Eye (Ajna)' },
  { key: 'crown', name: 'Crown (Sahasrara)' },
] as const;

function classifyState(score: number): 'Balanced' | 'Overactive' | 'Underactive' {
  if (score >= 65 && score <= 88) return 'Balanced';
  if (score > 88) return 'Overactive';
  return 'Underactive';
}

export class GeniusInsightsParser {
  public static async parseReport(params: {
    fileName: string;
    textContent?: string;
    imageBase64?: string;
    mimeType?: string;
  }): Promise<ChakraData> {
    const raw = params.textContent?.trim() || '';

    // Deterministic JSON or tabular text scan across all 7 Chakra centers
    if (raw) {
      const extracted = new Map<string, number>();
      const patterns: Array<{ name: string; regexes: RegExp[] }> = [
        { name: 'Root (Muladhara)', regexes: [/(?:root|muladhara|1st\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Sacral (Svadhisthana)', regexes: [/(?:sacral|svadhisthana|2nd\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Solar Plexus (Manipura)', regexes: [/(?:solar\s*plexus|manipura|3rd\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Heart (Anahata)', regexes: [/(?:heart|anahata|4th\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Throat (Vishuddha)', regexes: [/(?:throat|vishuddha|5th\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Third Eye (Ajna)', regexes: [/(?:third\s*eye|ajna|brow|6th\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
        { name: 'Crown (Sahasrara)', regexes: [/(?:crown|sahasrara|7th\s*chakra)[^0-9]{0,25}(\d{1,3})/i] },
      ];

      for (const p of patterns) {
        for (const rx of p.regexes) {
          const match = raw.match(rx);
          if (match) {
            const val = Math.max(10, Math.min(100, Number(match[1])));
            if (!Number.isNaN(val)) {
              extracted.set(p.name, val);
              break;
            }
          }
        }
      }

      if (extracted.size >= 4) {
        const centers = CHAKRA_CENTERS.map((c) => {
          const score = extracted.get(c.name) ?? 72;
          return {
            name: c.name,
            balanceScore: score,
            state: classifyState(score),
          };
        });
        return {
          provided: true,
          sourceFileName: params.fileName,
          notes: `Parsed ${extracted.size}/7 chakra centers deterministically from Genius Insights report "${params.fileName}".`,
          centers,
        };
      }
    }

    throw new Error(
      'Upload a Genius Insights text/CSV/JSON export containing numeric Chakra scores, or enter the 7 Chakra readings directly in the Workbench.'
    );
  }
}

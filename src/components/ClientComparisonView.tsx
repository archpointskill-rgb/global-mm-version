import { useEffect, useMemo, useState } from 'react';
import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { ArrowRight, Users, Compass, Check, AlertCircle } from 'lucide-react';
import type { BirdType, ClientAssessment, LockedReportDocument } from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import {
  resolveBrainDominance,
  resolveLearnerPattern,
  resolveVakProfile,
} from '../utils/ekasaReportHelpers';

interface ClientComparisonViewProps {
  assessments: ClientAssessment[];
  onOpenReport: (assessment: ClientAssessment) => void;
}

const SERIES_COLORS = ['#1E3A5F', '#0F766E', '#B45309', '#64748B'];

const BIRD_STYLE_DESC: Record<BirdType, string> = {
  Eagle: 'Decisive, outcome-focused, direct communicator',
  Owl: 'Analytical, detail-oriented, methodical thinker',
  Dove: 'Empathetic, harmony-seeking, steady collaborator',
  Peacock: 'Expressive, inspiring, relational connector',
};

function computeBirdSynergy(a: BirdType, b: BirdType): {
  label: string;
  note: string;
} {
  if (a === b) {
    return {
      label: `Aligned ${a} Duo`,
      note: `Shared pace and decision style (${BIRD_STYLE_DESC[a].toLowerCase()}). Watch for shared blind spots under stress.`,
    };
  }
  const pair = [a, b].sort().join('+');
  const map: Record<string, { label: string; note: string }> = {
    'Dove+Eagle': {
      label: 'Drive & Harmony Balance',
      note: 'Eagle supplies decisive momentum while Dove maintains trust and emotional continuity. Agree on timelines early.',
    },
    'Eagle+Owl': {
      label: 'Speed & Precision Synergy',
      note: 'Eagle drives action and Owl validates data and risk. Share brief written checkpoints so both feel heard.',
    },
    'Eagle+Peacock': {
      label: 'High-Energy Catalyst',
      note: 'Strong vision and persuasive energy together. Assign explicit owners so ideas translate into execution.',
    },
    'Dove+Owl': {
      label: 'Calm & Thoughtful Core',
      note: 'Steady, dependable, and deeply considered decisions. Schedule periodic nudges to commit faster on deadlines.',
    },
    'Dove+Peacock': {
      label: 'Warm People-First Pair',
      note: 'High empathy and relationship warmth. Keep clear priorities and boundaries to prevent over-committing.',
    },
    'Owl+Peacock': {
      label: 'Logic Meets Imagination',
      note: 'Peacock sparks ideas and Owl structures systems. Frame brainstorms separately from final reviews.',
    },
  };
  return (
    map[pair] || {
      label: 'Complementary Dynamic',
      note: 'Distinct communication preferences create balanced perspective when roles are clearly agreed.',
    }
  );
}

export function ClientComparisonView({
  assessments,
  onOpenReport,
}: ClientComparisonViewProps) {
  const readyAssessments = useMemo(
    () =>
      assessments.filter(
        (a) => a.stage === 'core_locked' || a.stage === 'finalized'
      ),
    [assessments]
  );

  const [reportsById, setReportsById] = useState<Record<string, LockedReportDocument | null>>({});
  const [loadingReports, setLoadingReports] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [contextLabel, setContextLabel] = useState<'couple' | 'family' | 'team'>('couple');

  const signature = useMemo(
    () => readyAssessments.map((a) => `${a.id}:${a.coreHash || ''}`).join('|'),
    [readyAssessments]
  );

  useEffect(() => {
    if (readyAssessments.length === 0) {
      setReportsById({});
      setSelectedIds([]);
      return;
    }
    let cancelled = false;
    setLoadingReports(true);
    Promise.all(
      readyAssessments.map(async (a) => {
        try {
          const rep = await AssessmentRepository.getLockedReport(a.id);
          return [a.id, rep] as const;
        } catch {
          return [a.id, null] as const;
        }
      })
    )
      .then((entries) => {
        if (cancelled) return;
        const map: Record<string, LockedReportDocument | null> = {};
        for (const [id, rep] of entries) map[id] = rep;
        setReportsById(map);
        setSelectedIds((prev) => {
          const valid = prev.filter((id) => Boolean(map[id]));
          if (valid.length >= 2) return valid;
          return entries
            .filter(([, rep]) => Boolean(rep))
            .slice(0, 2)
            .map(([id]) => id);
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });
    return () => {
      cancelled = true;
    };
  }, [signature]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const selectedEntries = useMemo(
    () =>
      selectedIds
        .map((id, idx) => {
          const assessment = readyAssessments.find((a) => a.id === id);
          const report = reportsById[id];
          if (!assessment || !report) return null;
          return {
            assessment,
            report,
            color: SERIES_COLORS[idx % SERIES_COLORS.length],
            brain: resolveBrainDominance(report.coreData),
            vak: resolveVakProfile(report.coreData),
            learner: resolveLearnerPattern(report.coreData),
          };
        })
        .filter((e): e is NonNullable<typeof e> => e !== null),
    [selectedIds, readyAssessments, reportsById]
  );

  const radarData = useMemo(() => {
    const metrics: Array<{ label: string; key: 'iq' | 'aq' | 'cq' | 'eq' }> = [
      { label: 'IS · Intellectual', key: 'iq' },
      { label: 'AS · Adversity', key: 'aq' },
      { label: 'CS · Creative', key: 'cq' },
      { label: 'ES · Emotional', key: 'eq' },
    ];
    return metrics.map((m) => {
      const row: Record<string, string | number> = { metric: m.label };
      for (const entry of selectedEntries) {
        row[entry.assessment.clientName] = entry.report.coreData.iaceq[m.key];
      }
      return row;
    });
  }, [selectedEntries]);

  const pairSynergies = useMemo(() => {
    const pairs: Array<{ a: string; b: string; birdA: BirdType; birdB: BirdType; label: string; note: string; gap: number }> = [];
    for (let i = 0; i < selectedEntries.length; i += 1) {
      for (let j = i + 1; j < selectedEntries.length; j += 1) {
        const ea = selectedEntries[i];
        const eb = selectedEntries[j];
        const syn = computeBirdSynergy(ea.report.coreData.innerBird, eb.report.coreData.innerBird);
        const avgA =
          (ea.report.coreData.iaceq.iq +
            ea.report.coreData.iaceq.aq +
            ea.report.coreData.iaceq.cq +
            ea.report.coreData.iaceq.eq) /
          4;
        const avgB =
          (eb.report.coreData.iaceq.iq +
            eb.report.coreData.iaceq.aq +
            eb.report.coreData.iaceq.cq +
            eb.report.coreData.iaceq.eq) /
          4;
        pairs.push({
          a: ea.assessment.clientName,
          b: eb.assessment.clientName,
          birdA: ea.report.coreData.innerBird,
          birdB: eb.report.coreData.innerBird,
          label: syn.label,
          note: syn.note,
          gap: Math.abs(Math.round(avgA - avgB)),
        });
      }
    }
    return pairs;
  }, [selectedEntries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Client Comparison &amp; Compatibility
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Compare 2 to 4 completed reports side-by-side for couples, families, or leadership teams.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
          {(['couple', 'family', 'team'] as const).map((ctx) => (
            <button
              key={ctx}
              type="button"
              onClick={() => setContextLabel(ctx)}
              className={`px-3 py-1.5 text-xs font-medium rounded capitalize transition-colors ${
                contextLabel === ctx
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {ctx}
            </button>
          ))}
        </div>
      </div>

      {/* Selector Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Users className="w-4 h-4 text-[#1E3A5F]" />
            <span>Select Clients to Compare ({selectedEntries.length}/4)</span>
          </div>
          <span className="text-xs text-slate-500">
            Showing {readyAssessments.length} report-ready client{readyAssessments.length === 1 ? '' : 's'}
          </span>
        </div>

        {loadingReports ? (
          <div className="h-10 bg-slate-100 rounded animate-pulse" />
        ) : readyAssessments.length === 0 ? (
          <div className="p-6 text-center border border-dashed border-slate-200 rounded-md">
            <AlertCircle className="w-5 h-5 text-slate-300 mx-auto mb-1.5" />
            <p className="text-xs font-medium text-slate-700">No generated reports available yet</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Generate at least two client reports from the Workbench or Google Sheet Sync to unlock compatibility comparisons.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {readyAssessments.map((item) => {
              const idx = selectedIds.indexOf(item.id);
              const isSelected = idx !== -1;
              const rep = reportsById[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!rep}
                  onClick={() => toggleSelect(item.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-full border transition-all duration-150 disabled:opacity-40 ${
                    isSelected
                      ? 'text-white border-transparent shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                  style={
                    isSelected
                      ? { backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }
                      : undefined
                  }
                >
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                  <span>{item.clientName}</span>
                  {rep && (
                    <span className={`font-mono text-[10px] ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                      {rep.coreData.innerBird}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedEntries.length < 2 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <Users className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">Select at least 2 clients</p>
          <p className="text-xs text-slate-500 mt-1">
            Pick two or more report-ready clients above to view their IACES radar overlay, bird synergy, and side-by-side comparison matrix.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Radar Overlay */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">
                IACES Overlay Radar
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Visual comparison of Intellectual, Adversity, Creative, and Emotional strengths.
              </p>
              <ResponsiveContainer width="100%" height={280}>
                <RadarChart data={radarData} outerRadius="72%">
                  <PolarGrid stroke="#E2E8F0" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#334155', fontSize: 11 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {selectedEntries.map((entry) => (
                    <Radar
                      key={entry.assessment.id}
                      name={entry.assessment.clientName}
                      dataKey={entry.assessment.clientName}
                      stroke={entry.color}
                      fill={entry.color}
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>

            {/* Synergy Highlights */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#0F766E]" />
                  <h2 className="text-sm font-semibold text-slate-900 capitalize">
                    {contextLabel} Synergy &amp; Dynamics
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Deterministic pairing insights derived from locked Inner Bird archetypes and IACES spread.
                </p>
              </div>
              <div className="space-y-2.5 overflow-y-auto max-h-[260px] pr-1">
                {pairSynergies.map((pair) => (
                  <div
                    key={`${pair.a}-${pair.b}`}
                    className="p-3 rounded-md border border-slate-200 bg-slate-50/70 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {pair.a} ({pair.birdA}) + {pair.b} ({pair.birdB})
                      </span>
                      <span className="text-[11px] font-medium text-[#0F766E] bg-teal-50 border border-teal-200 rounded-full px-2 py-0.5">
                        {pair.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{pair.note}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      Avg IACES spread: {pair.gap} pts
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Side-by-Side Comparison Matrix */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Side-by-Side Profile Matrix
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-2.5 px-4 font-medium text-slate-500 w-44">Dimension</th>
                    {selectedEntries.map((entry) => (
                      <th key={entry.assessment.id} className="py-2.5 px-4 font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: entry.color }}
                          />
                          <span>{entry.assessment.clientName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenReport(entry.assessment)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-normal text-[#1E3A5F] hover:underline"
                        >
                          <span>Open report</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Bird Combination</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 font-semibold text-slate-900">
                        {e.report.coreData.birdCombinationLabel}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">IACES Scores</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 font-mono tabular-nums text-slate-800">
                        IS {e.report.coreData.iaceq.iq} · AS {e.report.coreData.iaceq.aq} · CS {e.report.coreData.iaceq.cq} · ES {e.report.coreData.iaceq.eq}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Brain Dominance</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 text-slate-700">
                        {e.brain.dominantHemisphere} ({e.brain.leftBrainPct}% L / {e.brain.rightBrainPct}% R)
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Primary VAK</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 text-slate-700">
                        {e.vak.primaryModality} ({e.vak.visualPct}/{e.vak.auditoryPct}/{e.vak.kinestheticPct}%)
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Learner Pattern</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 text-slate-700">
                        {e.learner.primaryPattern}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Sun / Moon / Rising</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 text-slate-700">
                        {e.report.coreData.astrologySummary.sunSign} / {e.report.coreData.astrologySummary.moonSign} / {e.report.coreData.astrologySummary.ascendantSign}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-600">Life Path Number</td>
                    {selectedEntries.map((e) => (
                      <td key={e.assessment.id} className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {e.report.coreData.numerology.lifePathNumber}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

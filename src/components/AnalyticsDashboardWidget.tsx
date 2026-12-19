import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, BarChart3, Calendar, Layers, TrendingUp, X } from 'lucide-react';
import type { BirdType, ClientAssessment, LockedReportDocument } from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';

export interface AnalyticsDrillDown {
  label: string;
  assessmentIds: string[];
}

interface AnalyticsDashboardWidgetProps {
  assessments: ClientAssessment[];
  loading: boolean;
  activeDrillDown?: AnalyticsDrillDown | null;
  onDrillDownChange?: (filter: AnalyticsDrillDown | null) => void;
}

type ScoreViewMode = 'distribution' | 'averages';
type DeptGroupMode = 'department' | 'owner';
type DateRangePreset = 'all' | '7d' | '30d' | '90d' | 'ytd' | 'custom';
type TrendGranularity = 'weekly' | 'monthly';

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'ytd', label: 'YTD' },
  { id: 'custom', label: 'Custom' },
];

function toInputDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseInputDateBoundary(value: string, endOfDay: boolean): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = endOfDay
    ? new Date(year, month, day, 23, 59, 59, 999)
    : new Date(year, month, day, 0, 0, 0, 0);
  const ms = date.getTime();
  return Number.isFinite(ms) ? ms : null;
}

function parseTimestampMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    // Handle unix seconds vs milliseconds
    return value > 0 && value < 1e11 ? value * 1000 : value;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return parseInputDateBoundary(trimmed, false);
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === 'object') {
    const obj = value as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.toDate === 'function') {
      const ms = obj.toDate().getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
    if (typeof obj._seconds === 'number' && Number.isFinite(obj._seconds)) {
      return obj._seconds * 1000;
    }
  }
  return null;
}

function getAssessmentDateMs(a: ClientAssessment): number | null {
  return (
    parseTimestampMs(a.createdAt) ??
    parseTimestampMs(a.reportGeneratedAt) ??
    parseTimestampMs(a.updatedAt)
  );
}

function getPresetBounds(
  preset: DateRangePreset,
  customStart: string,
  customEnd: string
): { startMs: number | null; endMs: number | null } {
  const now = new Date();
  const todayEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  ).getTime();

  if (preset === 'all') {
    return { startMs: null, endMs: null };
  }
  if (preset === '7d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    return { startMs: start.getTime(), endMs: todayEnd };
  }
  if (preset === '30d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
    return { startMs: start.getTime(), endMs: todayEnd };
  }
  if (preset === '90d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89, 0, 0, 0, 0);
    return { startMs: start.getTime(), endMs: todayEnd };
  }
  if (preset === 'ytd') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return { startMs: start.getTime(), endMs: todayEnd };
  }
  return {
    startMs: customStart ? parseInputDateBoundary(customStart, false) : null,
    endMs: customEnd ? parseInputDateBoundary(customEnd, true) : null,
  };
}

function formatRangeSummary(
  preset: DateRangePreset,
  customStart: string,
  customEnd: string
): string {
  if (preset === 'all') return 'All time';
  if (preset === '7d') return 'Last 7 days';
  if (preset === '30d') return 'Last 30 days';
  if (preset === '90d') return 'Last 90 days';
  if (preset === 'ytd') return `Year to date (${new Date().getFullYear()})`;
  if (customStart && customEnd) return `${customStart} to ${customEnd}`;
  if (customStart) return `From ${customStart}`;
  if (customEnd) return `Up to ${customEnd}`;
  return 'Custom range';
}

const BIRD_COLORS: Record<BirdType, string> = {
  Eagle: '#1E3A5F',
  Owl: '#475569',
  Dove: '#0F766E',
  Peacock: '#B45309',
};

const SCORE_BANDS = [
  { label: '55–69', min: 0, max: 69 },
  { label: '70–79', min: 70, max: 79 },
  { label: '80–89', min: 80, max: 89 },
  { label: '90–100', min: 90, max: 100 },
] as const;

function deriveDepartment(a: ClientAssessment): string {
  const custom = (a as ClientAssessment & { department?: string }).department?.trim();
  if (custom) return custom;
  if (a.deliveryStatus === 'counselled' || a.deliveryStatus === 'emailed') {
    return 'Client Delivery';
  }
  if (a.stage === 'core_locked' || a.stage === 'finalized') {
    return 'Counselling';
  }
  if (a.stage === 'onboarding_verified' || a.stage === 'skill_verification') {
    return 'IT Processing';
  }
  return 'Onboarding';
}

function classifyStatusBucket(
  a: ClientAssessment
): 'Pending' | 'In Progress' | 'Report Ready' | 'Delivered' {
  if (a.deliveryStatus === 'counselled' || a.deliveryStatus === 'emailed') {
    return 'Delivered';
  }
  if (a.stage === 'core_locked' || a.stage === 'finalized') {
    return 'Report Ready';
  }
  if (a.stage === 'onboarding_verified' || a.stage === 'skill_verification') {
    return 'In Progress';
  }
  return 'Pending';
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
}

function ChartTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-md shadow-md px-3 py-2 text-xs">
      <div className="font-semibold text-slate-900 mb-1.5 border-b border-slate-100 pb-1">
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#1E3A5F' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsDashboardWidget({
  assessments,
  loading,
  activeDrillDown,
  onDrillDownChange,
}: AnalyticsDashboardWidgetProps) {
  const [reportsById, setReportsById] = useState<Record<string, LockedReportDocument | null>>({});
  const [loadingReports, setLoadingReports] = useState(false);
  const [scoreMode, setScoreMode] = useState<ScoreViewMode>('distribution');
  const [deptMode, setDeptMode] = useState<DeptGroupMode>('department');
  const [trendMode, setTrendMode] = useState<TrendGranularity>('monthly');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const assessmentSignature = useMemo(
    () => assessments.map((a) => `${a.id}:${a.coreHash || ''}:${a.stage}`).join('|'),
    [assessments]
  );

  useEffect(() => {
    if (assessments.length === 0) {
      setReportsById({});
      return;
    }
    let cancelled = false;
    setLoadingReports(true);
    Promise.all(
      assessments.map(async (a) => {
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
        for (const [id, rep] of entries) {
          map[id] = rep;
        }
        setReportsById(map);
      })
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assessmentSignature]);

  const isInvalidCustomRange =
    datePreset === 'custom' &&
    Boolean(customStartDate) &&
    Boolean(customEndDate) &&
    customStartDate > customEndDate;

  const isDateFiltered =
    datePreset !== 'all' &&
    (datePreset !== 'custom' || Boolean(customStartDate) || Boolean(customEndDate));

  const filteredAssessments = useMemo(() => {
    if (!isDateFiltered) return assessments;
    if (isInvalidCustomRange) return [];
    const { startMs, endMs } = getPresetBounds(datePreset, customStartDate, customEndDate);
    return assessments.filter((a) => {
      const ts = getAssessmentDateMs(a);
      if (ts === null) return false;
      if (startMs !== null && ts < startMs) return false;
      if (endMs !== null && ts > endMs) return false;
      return true;
    });
  }, [assessments, datePreset, customStartDate, customEndDate, isDateFiltered, isInvalidCustomRange]);

  const scoredReports = useMemo(() => {
    return filteredAssessments
      .map((a) => reportsById[a.id])
      .filter((r): r is LockedReportDocument => Boolean(r && r.coreData?.iaceq));
  }, [filteredAssessments, reportsById]);

  const handleSelectPreset = (preset: DateRangePreset) => {
    if (preset === 'custom' && !customStartDate && !customEndDate) {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
      setCustomStartDate(toInputDateString(thirtyDaysAgo));
      setCustomEndDate(toInputDateString(now));
    }
    setDatePreset(preset);
  };

  const handleResetDateRange = () => {
    setDatePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
  };

  const scoreDistributionData = useMemo(() => {
    return SCORE_BANDS.map((band) => {
      let isCount = 0;
      let asCount = 0;
      let csCount = 0;
      let esCount = 0;
      for (const rep of scoredReports) {
        const { iq, aq, cq, eq } = rep.coreData.iaceq;
        if (iq >= band.min && iq <= band.max) isCount += 1;
        if (aq >= band.min && aq <= band.max) asCount += 1;
        if (cq >= band.min && cq <= band.max) csCount += 1;
        if (eq >= band.min && eq <= band.max) esCount += 1;
      }
      return {
        band: band.label,
        'IS (Intellectual)': isCount,
        'AS (Adversity)': asCount,
        'CS (Creative)': csCount,
        'ES (Emotional)': esCount,
      };
    });
  }, [scoredReports]);

  const scoreAveragesData = useMemo(() => {
    if (scoredReports.length === 0) return [];
    const totals = scoredReports.reduce(
      (acc, rep) => ({
        iq: acc.iq + rep.coreData.iaceq.iq,
        aq: acc.aq + rep.coreData.iaceq.aq,
        cq: acc.cq + rep.coreData.iaceq.cq,
        eq: acc.eq + rep.coreData.iaceq.eq,
      }),
      { iq: 0, aq: 0, cq: 0, eq: 0 }
    );
    const n = scoredReports.length;
    return [
      { metric: 'IS · Intellectual', avg: Math.round(totals.iq / n), color: '#1E3A5F' },
      { metric: 'AS · Adversity', avg: Math.round(totals.aq / n), color: '#B45309' },
      { metric: 'CS · Creative', avg: Math.round(totals.cq / n), color: '#0F766E' },
      { metric: 'ES · Emotional', avg: Math.round(totals.eq / n), color: '#475569' },
    ];
  }, [scoredReports]);

  const birdCounts = useMemo(() => {
    const counts: Record<BirdType, number> = { Eagle: 0, Owl: 0, Dove: 0, Peacock: 0 };
    for (const rep of scoredReports) {
      const bird = rep.coreData.innerBird;
      if (bird in counts) counts[bird] += 1;
    }
    return counts;
  }, [scoredReports]);

  const statusByDepartmentData = useMemo(() => {
    const grouped = new Map<
      string,
      {
        name: string;
        Pending: number;
        'In Progress': number;
        'Report Ready': number;
        Delivered: number;
        total: number;
      }
    >();

    if (deptMode === 'department') {
      // Preserve canonical practice department order so bars read cleanly left-to-right
      for (const seed of ['Onboarding', 'IT Processing', 'Counselling', 'Client Delivery']) {
        grouped.set(seed, {
          name: seed,
          Pending: 0,
          'In Progress': 0,
          'Report Ready': 0,
          Delivered: 0,
          total: 0,
        });
      }
    }

    for (const a of filteredAssessments) {
      const key =
        deptMode === 'department'
          ? deriveDepartment(a)
          : a.ownerName?.trim() || 'Unassigned';
      if (!grouped.has(key)) {
        grouped.set(key, {
          name: key,
          Pending: 0,
          'In Progress': 0,
          'Report Ready': 0,
          Delivered: 0,
          total: 0,
        });
      }
      const bucket = grouped.get(key)!;
      const status = classifyStatusBucket(a);
      bucket[status] += 1;
      bucket.total += 1;
    }

    return Array.from(grouped.values()).filter((g) => deptMode === 'department' || g.total > 0);
  }, [filteredAssessments, deptMode]);

  const trendSeriesData = useMemo(() => {
    const buckets = new Map<
      string,
      { key: string; label: string; sortMs: number; volume: number; scoreSum: number; scoreCount: number }
    >();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (const a of filteredAssessments) {
      const ts = getAssessmentDateMs(a);
      if (ts === null) continue;
      const d = new Date(ts);
      let key: string;
      let label: string;
      let sortMs: number;
      if (trendMode === 'monthly') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
        sortMs = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
      } else {
        const dayOfWeek = d.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const weekStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() + mondayOffset);
        key = toInputDateString(weekStart);
        label = `${monthNames[weekStart.getMonth()]} ${weekStart.getDate()}`;
        sortMs = weekStart.getTime();
      }

      if (!buckets.has(key)) {
        buckets.set(key, { key, label, sortMs, volume: 0, scoreSum: 0, scoreCount: 0 });
      }
      const bucket = buckets.get(key)!;
      bucket.volume += 1;
      const rep = reportsById[a.id];
      if (rep?.coreData?.iaceq) {
        const avg =
          (rep.coreData.iaceq.iq +
            rep.coreData.iaceq.aq +
            rep.coreData.iaceq.cq +
            rep.coreData.iaceq.eq) /
          4;
        bucket.scoreSum += avg;
        bucket.scoreCount += 1;
      }
    }

    return Array.from(buckets.values())
      .sort((a, b) => a.sortMs - b.sortMs)
      .slice(-12)
      .map((b) => ({
        label: b.label,
        Dossiers: b.volume,
        'Avg IACES': b.scoreCount > 0 ? Math.round(b.scoreSum / b.scoreCount) : null,
      }));
  }, [filteredAssessments, reportsById, trendMode]);

  const toggleDrillDown = (label: string, matchingIds: string[]) => {
    if (!onDrillDownChange) return;
    if (activeDrillDown?.label === label) {
      onDrillDownChange(null);
    } else {
      onDrillDownChange({ label, assessmentIds: matchingIds });
    }
  };

  const handleScoreBandClick = (bandLabel: string) => {
    const band = SCORE_BANDS.find((b) => b.label === bandLabel);
    if (!band) return;
    const ids = filteredAssessments
      .filter((a) => {
        const rep = reportsById[a.id];
        if (!rep?.coreData?.iaceq) return false;
        const { iq, aq, cq, eq } = rep.coreData.iaceq;
        return [iq, aq, cq, eq].some((v) => v >= band.min && v <= band.max);
      })
      .map((a) => a.id);
    toggleDrillDown(`Score band ${band.label}`, ids);
  };

  const handleBirdChipClick = (bird: BirdType) => {
    const ids = filteredAssessments
      .filter((a) => reportsById[a.id]?.coreData?.innerBird === bird)
      .map((a) => a.id);
    toggleDrillDown(`Inner Bird: ${bird}`, ids);
  };

  const handleDeptBarClick = (name: string) => {
    const ids = filteredAssessments
      .filter((a) => {
        const key =
          deptMode === 'department'
            ? deriveDepartment(a)
            : a.ownerName?.trim() || 'Unassigned';
        return key === name;
      })
      .map((a) => a.id);
    toggleDrillDown(`${deptMode === 'department' ? 'Dept' : 'Owner'}: ${name}`, ids);
  };

  const isLoading = loading || loadingReports;
  const rangeSummary = formatRangeSummary(datePreset, customStartDate, customEndDate);

  return (
    <section aria-label="Practice Analytics" className="space-y-3">
      {/* Compact Date Range Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Calendar className="w-4 h-4 text-[#1E3A5F] shrink-0" />
            <span>Practice Analytics</span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            |
          </span>
          <span className="text-xs text-slate-500 tabular-nums">
            {isDateFiltered
              ? `Showing ${filteredAssessments.length} of ${assessments.length} dossier${assessments.length === 1 ? '' : 's'} · ${rangeSummary}`
              : `${assessments.length} dossier${assessments.length === 1 ? '' : 's'} · ${rangeSummary}`}
          </span>
          {isInvalidCustomRange && (
            <span className="text-xs font-medium text-amber-700">
              Start date must be on or before end date
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md overflow-x-auto"
            role="group"
            aria-label="Analytics date range presets"
          >
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-150 whitespace-nowrap shrink-0 ${
                  datePreset === preset.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Start date"
                value={customStartDate}
                max={customEndDate || undefined}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-2 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
              <span className="text-[11px] text-slate-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEndDate}
                min={customStartDate || undefined}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-2 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
            </div>
          )}

          {isDateFiltered && (
            <button
              type="button"
              onClick={handleResetDateRange}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Chart 1: Client Score Distributions (IACES) */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Client Score Distributions
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {scoredReports.length > 0
                ? `IACES indices across ${scoredReports.length} generated report${scoredReports.length === 1 ? '' : 's'}`
                : 'Generate reports to populate IACES score analytics'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0">
            <button
              type="button"
              onClick={() => setScoreMode('distribution')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-200 whitespace-nowrap ${
                scoreMode === 'distribution'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bands
            </button>
            <button
              type="button"
              onClick={() => setScoreMode('averages')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-200 whitespace-nowrap ${
                scoreMode === 'averages'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Averages
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[240px]">
          {isLoading ? (
            <div className="h-[240px] bg-slate-50 rounded-md animate-pulse" />
          ) : scoredReports.length === 0 ? (
            <div className="h-[240px] border border-dashed border-slate-200 rounded-md flex flex-col items-center justify-center text-center px-6">
              <BarChart3 className="w-6 h-6 text-slate-300 mb-2" />
              <p className="text-xs font-medium text-slate-700">
                {isDateFiltered && assessments.length > 0
                  ? 'No scored reports in selected period'
                  : 'No scored reports yet'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                {isDateFiltered && assessments.length > 0
                  ? 'Try widening the date range or resetting to All Time to view client score distributions.'
                  : 'Import a client row or run the Skill Workbench to visualize IS, AS, CS, and ES distributions.'}
              </p>
              {isDateFiltered && assessments.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetDateRange}
                  className="mt-3 px-3 py-1 text-[11px] font-medium text-[#1E3A5F] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 transition-colors"
                >
                  Show all dates
                </button>
              )}
            </div>
          ) : scoreMode === 'distribution' ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={scoreDistributionData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                onClick={(state) => {
                  if (state && typeof state.activeLabel === 'string') {
                    handleScoreBandClick(state.activeLabel);
                  }
                }}
                style={{ cursor: onDrillDownChange ? 'pointer' : 'default' }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="band"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F8FAFC' }} />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                />
                <Bar dataKey="IS (Intellectual)" fill="#1E3A5F" radius={[3, 3, 0, 0]} maxBarSize={20} />
                <Bar dataKey="AS (Adversity)" fill="#B45309" radius={[3, 3, 0, 0]} maxBarSize={20} />
                <Bar dataKey="CS (Creative)" fill="#0F766E" radius={[3, 3, 0, 0]} maxBarSize={20} />
                <Bar dataKey="ES (Emotional)" fill="#64748B" radius={[3, 3, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={scoreAveragesData}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="metric"
                  width={108}
                  tick={{ fill: '#334155', fontSize: 11, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F8FAFC' }} />
                <Bar dataKey="avg" name="Average Score" radius={[0, 4, 4, 0]} barSize={24}>
                  {scoreAveragesData.map((entry) => (
                    <Cell key={entry.metric} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Inner Bird Distribution Footer */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 font-medium">
            Inner Bird Mix{onDrillDownChange ? ' · click to filter' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            {(['Eagle', 'Owl', 'Dove', 'Peacock'] as BirdType[]).map((bird) => {
              const isSelected = activeDrillDown?.label === `Inner Bird: ${bird}`;
              return (
                <button
                  key={bird}
                  type="button"
                  onClick={() => handleBirdChipClick(bird)}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-all duration-150 ${
                    isSelected
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: isSelected ? '#FFFFFF' : BIRD_COLORS[bird] }}
                  />
                  <span>{bird}</span>
                  <strong className={`font-mono ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                    {birdCounts[bird]}
                  </strong>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Chart 2: Assessment Statuses by Department */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0F766E]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Assessment Statuses by Department
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {filteredAssessments.length > 0
                ? `${filteredAssessments.length} dossier${filteredAssessments.length === 1 ? '' : 's'} grouped by ${deptMode === 'department' ? 'practice department' : 'assigned owner'}`
                : isDateFiltered && assessments.length > 0
                  ? `No dossiers found for ${rangeSummary.toLowerCase()}`
                  : 'Client dossiers appear here as they move through stages'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0">
            <button
              type="button"
              onClick={() => setDeptMode('department')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-200 whitespace-nowrap ${
                deptMode === 'department'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Department
            </button>
            <button
              type="button"
              onClick={() => setDeptMode('owner')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-200 whitespace-nowrap ${
                deptMode === 'owner'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Owner
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[240px]">
          {loading ? (
            <div className="h-[240px] bg-slate-50 rounded-md animate-pulse" />
          ) : filteredAssessments.length === 0 ? (
            <div className="h-[240px] border border-dashed border-slate-200 rounded-md flex flex-col items-center justify-center text-center px-6">
              <Layers className="w-6 h-6 text-slate-300 mb-2" />
              <p className="text-xs font-medium text-slate-700">
                {isDateFiltered && assessments.length > 0
                  ? 'No dossiers in selected period'
                  : 'No dossiers in pipeline yet'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                {isDateFiltered && assessments.length > 0
                  ? 'Adjust your start/end dates or switch back to All Time to view pipeline workload.'
                  : 'Once clients are onboarded or synced from Google Sheets, workload by department updates automatically.'}
              </p>
              {isDateFiltered && assessments.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetDateRange}
                  className="mt-3 px-3 py-1 text-[11px] font-medium text-[#1E3A5F] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 transition-colors"
                >
                  Show all dates
                </button>
              )}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={statusByDepartmentData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                onClick={(state) => {
                  if (state && typeof state.activeLabel === 'string') {
                    handleDeptBarClick(state.activeLabel);
                  }
                }}
                style={{ cursor: onDrillDownChange ? 'pointer' : 'default' }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F8FAFC' }} />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                />
                <Bar dataKey="Pending" stackId="s" fill="#D97706" maxBarSize={38} />
                <Bar dataKey="In Progress" stackId="s" fill="#1E3A5F" maxBarSize={38} />
                <Bar dataKey="Report Ready" stackId="s" fill="#0F766E" maxBarSize={38} />
                <Bar
                  dataKey="Delivered"
                  stackId="s"
                  fill="#059669"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={38}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Status Totals Footer */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
          <span className="text-slate-500 font-medium">Pipeline Health</span>
          <div className="flex flex-wrap items-center gap-3">
            {[
              { label: 'Pending', color: '#D97706', count: filteredAssessments.filter((a) => classifyStatusBucket(a) === 'Pending').length },
              { label: 'Active', color: '#1E3A5F', count: filteredAssessments.filter((a) => classifyStatusBucket(a) === 'In Progress').length },
              { label: 'Ready', color: '#0F766E', count: filteredAssessments.filter((a) => classifyStatusBucket(a) === 'Report Ready').length },
              { label: 'Delivered', color: '#059669', count: filteredAssessments.filter((a) => classifyStatusBucket(a) === 'Delivered').length },
            ].map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span>{item.label}</span>
                <strong className="font-mono text-slate-900">{item.count}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>
      </div>

      {/* Chart 3: Time-Series Trend (Volume & Average IACES) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Volume &amp; Average IACES Trend
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {trendSeriesData.length > 0
                ? `${trendMode === 'monthly' ? 'Monthly' : 'Weekly'} dossier volume alongside average composite IACES index`
                : 'Add or import dossiers over time to plot volume and score trends'}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0">
            <button
              type="button"
              onClick={() => setTrendMode('weekly')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-150 ${
                trendMode === 'weekly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setTrendMode('monthly')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-all duration-150 ${
                trendMode === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="h-[200px] bg-slate-50 rounded-md animate-pulse" />
        ) : trendSeriesData.length === 0 ? (
          <div className="h-[180px] border border-dashed border-slate-200 rounded-md flex flex-col items-center justify-center text-center px-6">
            <Activity className="w-6 h-6 text-slate-300 mb-2" />
            <p className="text-xs font-medium text-slate-700">No dated trend data in this period</p>
            <p className="text-[11px] text-slate-500 mt-1 max-w-sm">
              Once dossiers are created or imported within your selected date range, trend bars and average score lines plot here automatically.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={210}>
            <ComposedChart data={trendSeriesData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#64748B', fontSize: 11 }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="vol"
                allowDecimals={false}
                tick={{ fill: '#64748B', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="score"
                orientation="right"
                domain={[0, 100]}
                tick={{ fill: '#0F766E', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F8FAFC' }} />
              <Legend
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
              />
              <Bar
                yAxisId="vol"
                dataKey="Dossiers"
                fill="#CBD5E1"
                radius={[3, 3, 0, 0]}
                maxBarSize={32}
              />
              <Line
                yAxisId="score"
                type="monotone"
                dataKey="Avg IACES"
                stroke="#0F766E"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#0F766E', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

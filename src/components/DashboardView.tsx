import { useState } from 'react';
import {
  ArrowRight,
  Download,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { AssessmentStage, ClientAssessment, TeamMember } from '../types/ekasa';
import { exportAssessmentsToCsv } from '../services/GoogleSheetsSyncService';
import {
  AnalyticsDashboardWidget,
  type AnalyticsDrillDown,
} from './AnalyticsDashboardWidget';
import { FormLinkGeneratorCard } from './FormLinkGeneratorCard';
import { GoogleSheetSyncCard } from './GoogleSheetSyncCard';

interface DashboardViewProps {
  assessments: ClientAssessment[];
  loading: boolean;
  currentUser: TeamMember;
  canOnboarding: boolean;
  canBatchUpload: boolean;
  canItWorkbench: boolean;
  canCounselling: boolean;
  canClientFormPreview: boolean;
  onRefreshAssessments: () => Promise<void>;
  onOpenBatchUpload: () => void;
  onOpenClientFormPreview: () => void;
  onOpenOnboardingDesk: (assessment?: ClientAssessment) => void;
  onOpenItWorkbench: (assessment: ClientAssessment) => void;
  onOpenCounselling: () => void;
}

const STAGE_LABEL: Record<AssessmentStage, string> = {
  client_submitted: 'Client Submitted',
  onboarding_verified: 'Ready for IT',
  intake: 'Intake',
  skill_verification: 'IT Processing',
  core_locked: 'Core Locked',
  finalized: 'Finalized',
};

const STAGE_META: Record<
  AssessmentStage,
  { container: string; dot: string; pulse: boolean }
> = {
  client_submitted: {
    container: 'bg-amber-50 text-amber-800 border-amber-200 group-hover:border-amber-300',
    dot: 'bg-amber-500',
    pulse: true,
  },
  onboarding_verified: {
    container: 'bg-sky-50 text-[#1E3A5F] border-sky-200 group-hover:border-sky-300',
    dot: 'bg-[#1E3A5F]',
    pulse: true,
  },
  intake: {
    container: 'bg-slate-100 text-slate-700 border-slate-200 group-hover:border-slate-300',
    dot: 'bg-slate-500',
    pulse: false,
  },
  skill_verification: {
    container: 'bg-amber-50 text-amber-800 border-amber-200 group-hover:border-amber-300',
    dot: 'bg-amber-500',
    pulse: true,
  },
  core_locked: {
    container: 'bg-teal-50 text-teal-800 border-teal-200 group-hover:border-teal-300',
    dot: 'bg-teal-600',
    pulse: false,
  },
  finalized: {
    container: 'bg-emerald-50 text-emerald-800 border-emerald-200 group-hover:border-emerald-300',
    dot: 'bg-emerald-600',
    pulse: false,
  },
};

function StatusDot({ colorClass, pulse }: { colorClass: string; pulse?: boolean }) {
  return (
    <span className="relative inline-flex w-2 h-2 shrink-0" aria-hidden="true">
      {pulse && (
        <span
          className={`absolute inline-flex w-full h-full rounded-full ${colorClass} ekasa-pulse-ring`}
        />
      )}
      <span className={`relative inline-flex w-2 h-2 rounded-full ${colorClass}`} />
    </span>
  );
}

export function DashboardView({
  assessments,
  loading,
  currentUser,
  canOnboarding,
  canBatchUpload,
  canItWorkbench,
  canCounselling,
  canClientFormPreview,
  onRefreshAssessments,
  onOpenBatchUpload,
  onOpenClientFormPreview,
  onOpenOnboardingDesk,
  onOpenItWorkbench,
  onOpenCounselling,
}: DashboardViewProps) {
  const [hubTab, setHubTab] = useState<'form_link' | 'google_sheet'>('google_sheet');
  const [stageFilter, setStageFilter] = useState<'all' | 'onboarding' | 'processing' | 'ready'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [drillDown, setDrillDown] = useState<AnalyticsDrillDown | null>(null);

  const awaitingOnboarding = assessments.filter(
    (a) => a.stage === 'client_submitted' || !a.onboardingVerified
  ).length;
  const inProcessing = assessments.filter(
    (a) =>
      a.stage === 'onboarding_verified' ||
      a.stage === 'intake' ||
      a.stage === 'skill_verification'
  ).length;
  const finalizedCount = assessments.filter(
    (a) => a.stage === 'core_locked' || a.stage === 'finalized'
  ).length;

  const filtered = assessments
    .filter((a) => {
      if (drillDown && !drillDown.assessmentIds.includes(a.id)) {
        return false;
      }
      if (stageFilter === 'onboarding') {
        if (!(a.stage === 'client_submitted' || !a.onboardingVerified)) return false;
      } else if (stageFilter === 'processing') {
        if (
          !(
            a.stage === 'onboarding_verified' ||
            a.stage === 'intake' ||
            a.stage === 'skill_verification'
          )
        ) {
          return false;
        }
      } else if (stageFilter === 'ready') {
        if (!(a.stage === 'core_locked' || a.stage === 'finalized')) return false;
      }

      const term = searchTerm.trim().toLowerCase();
      if (!term) return true;
      return (
        a.clientName.toLowerCase().includes(term) ||
        a.clientCode.toLowerCase().includes(term) ||
        (a.clientEmail || '').toLowerCase().includes(term) ||
        (a.clientPhone || '').toLowerCase().includes(term) ||
        a.birthPlace.toLowerCase().includes(term) ||
        (a.department || '').toLowerCase().includes(term) ||
        (a.tags || []).some((t) => t.toLowerCase().includes(term))
      );
    })
    .slice(0, 25);

  const handleExportCsv = () => {
    const csv = exportAssessmentsToCsv(assessments);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ekasa-global-pipeline-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAssessments();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Practice Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Client intake links, Google Sheet sync, and live assessment pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canClientFormPreview && (
            <button
              type="button"
              onClick={onOpenClientFormPreview}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Client Form Page</span>
            </button>
          )}

          {canBatchUpload && (
            <button
              type="button"
              onClick={onOpenBatchUpload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Client Upload</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setStageFilter('all')}
          className={`text-left bg-white border rounded-lg p-4 transition-colors ${
            stageFilter === 'all' ? 'border-[#1E3A5F]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">Total Clients</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {assessments.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStageFilter('onboarding');
            if (canOnboarding && awaitingOnboarding > 0 && stageFilter === 'onboarding') {
              onOpenOnboardingDesk();
            }
          }}
          className={`text-left bg-white border rounded-lg p-4 transition-colors ${
            stageFilter === 'onboarding'
              ? 'border-amber-600'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">Needs Onboarding</div>
          <div className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">
            {awaitingOnboarding}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStageFilter('processing');
            if (stageFilter === 'processing') {
              const target = assessments.find(
                (a) =>
                  a.stage === 'onboarding_verified' ||
                  a.stage === 'intake' ||
                  a.stage === 'skill_verification'
              );
              if (canItWorkbench && target) onOpenItWorkbench(target);
            }
          }}
          className={`text-left bg-white border rounded-lg p-4 transition-colors ${
            stageFilter === 'processing'
              ? 'border-[#1E3A5F]'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">In IT Processing</div>
          <div className="mt-1 text-2xl font-semibold text-[#1E3A5F] tabular-nums">
            {inProcessing}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStageFilter('ready');
            if (stageFilter === 'ready' && canCounselling) onOpenCounselling();
          }}
          className={`text-left bg-white border rounded-lg p-4 transition-colors ${
            stageFilter === 'ready'
              ? 'border-emerald-700'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">Reports Ready</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {finalizedCount}
          </div>
        </button>
      </div>

      {/* Live Recharts Analytics Widget */}
      <AnalyticsDashboardWidget
        assessments={assessments}
        loading={loading}
        activeDrillDown={drillDown}
        onDrillDownChange={setDrillDown}
      />

      {/* Unified Client Intake & Form Generation Hub */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setHubTab('google_sheet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                hubTab === 'google_sheet'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Google Sheet Sync</span>
            </button>
            <button
              type="button"
              onClick={() => setHubTab('form_link')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                hubTab === 'form_link'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-[#1E3A5F]" />
              <span>10-Min Form Link</span>
            </button>
          </div>
        </div>

        <div className={hubTab === 'google_sheet' ? '' : 'hidden'}>
          <GoogleSheetSyncCard
            currentUser={currentUser}
            assessments={assessments}
            onRefreshAssessments={onRefreshAssessments}
          />
        </div>

        <div className={hubTab === 'form_link' ? '' : 'hidden'}>
          <FormLinkGeneratorCard
            currentUser={currentUser}
            onRefreshAssessments={onRefreshAssessments}
            onOpenClientFormPreview={canClientFormPreview ? onOpenClientFormPreview : undefined}
          />
        </div>
      </div>

      {/* Live Client Pipeline Data Grid */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Client Data &amp; Pipeline
            </h2>
            {drillDown && (
              <button
                type="button"
                onClick={() => setDrillDown(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium text-[#1E3A5F] bg-sky-50 border border-sky-200 rounded-full hover:bg-sky-100 transition-colors"
              >
                <span>Chart filter: {drillDown.label} ({drillDown.assessmentIds.length})</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'onboarding', label: 'Onboarding' },
                  { id: 'processing', label: 'Processing' },
                  { id: 'ready', label: 'Ready' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStageFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    stageFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, ID, email, city..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
            <button
              type="button"
              disabled={assessments.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-9 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No client records yet</p>
            <p className="text-xs text-slate-500">
              Generate a 10-minute form link, sync a Google Sheet, or upload client inputs directly.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Client ID</th>
                  <th className="py-2.5 px-4">Client</th>
                  <th className="py-2.5 px-4">Birth &amp; Location</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-4 text-right">Next Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((item) => {
                  const needsOnboarding = item.stage === 'client_submitted' || !item.onboardingVerified;
                  const stageMeta = STAGE_META[item.stage];
                  const payment = item.paymentStatus || 'pending';
                  return (
                    <tr
                      key={item.id}
                      onClick={() =>
                        needsOnboarding && canOnboarding
                          ? onOpenOnboardingDesk(item)
                          : canItWorkbench
                            ? onOpenItWorkbench(item)
                            : onOpenOnboardingDesk(item)
                      }
                      className="group hover:bg-slate-50/90 cursor-pointer transition-colors duration-150"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.clientCode}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{item.clientName}</div>
                        <div className="text-xs text-slate-500">
                          {item.clientPhone || '—'} · {item.clientEmail || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {item.birthDate} · {item.birthTime} · {item.birthPlace}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all duration-200 group-hover:shadow-sm ${
                            payment === 'verified'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : payment === 'paid'
                                ? 'bg-sky-50 text-[#1E3A5F] border-sky-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          <StatusDot
                            colorClass={
                              payment === 'verified'
                                ? 'bg-emerald-600'
                                : payment === 'paid'
                                  ? 'bg-[#1E3A5F]'
                                  : 'bg-amber-500'
                            }
                            pulse={payment === 'pending'}
                          />
                          <span>
                            {payment === 'verified'
                              ? 'Verified'
                              : payment === 'paid'
                                ? 'Paid'
                                : 'Pending'}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all duration-200 group-hover:-translate-y-px group-hover:shadow-sm ${stageMeta.container}`}
                        >
                          <StatusDot colorClass={stageMeta.dot} pulse={stageMeta.pulse} />
                          <span>{STAGE_LABEL[item.stage]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {needsOnboarding && canOnboarding ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenOnboardingDesk(item);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline"
                          >
                            <span>Verify in CRM</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : canItWorkbench ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenItWorkbench(item);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline"
                          >
                            <span>Open Workbench</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenOnboardingDesk(item);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:underline"
                          >
                            <span>View</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

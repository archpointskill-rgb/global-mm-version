import { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  ArrowRight,
  History,
  Tag,
  X,
  Save,
  Building2,
} from 'lucide-react';
import type {
  AssessmentStage,
  AuditLogEntry,
  ClientAssessment,
  DeliveryStatus,
  TeamMember,
} from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';

interface AssessmentsListViewProps {
  assessments: ClientAssessment[];
  loading: boolean;
  currentUser: TeamMember;
  onSelectAssessment: (assessment: ClientAssessment) => void;
  onViewReport?: (assessment: ClientAssessment) => void;
  onOpenBatchOnboarding: () => void;
  onRefreshAssessments: () => Promise<void>;
}

const DEPARTMENT_PRESETS = [
  'Onboarding',
  'IT Processing',
  'Counselling',
  'Client Delivery',
  'VIP Advisory',
  'Corporate',
  'Couples & Family',
];

const TAG_PRESETS = ['VIP', 'Couple', 'Family', 'Urgent', 'Follow-up', 'Corporate'];

const STAGE_LABEL: Record<AssessmentStage, string> = {
  client_submitted: 'Client Submitted',
  onboarding_verified: 'Ready for IT',
  intake: 'Intake',
  skill_verification: 'IT Processing',
  core_locked: 'Report Generated',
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

const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  not_sent: 'Pending Delivery',
  emailed: 'Emailed',
  counselled: 'Counselled',
};

const DELIVERY_STYLE: Record<DeliveryStatus, string> = {
  not_sent: 'text-slate-600 bg-slate-50 border-slate-200',
  emailed: 'text-[#1E3A5F] bg-sky-50 border-sky-200',
  counselled: 'text-emerald-800 bg-emerald-50 border-emerald-200',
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

function formatLogTime(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return value;
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const d = (value as { toDate: () => Date }).toDate();
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '';
}

export function AssessmentsListView({
  assessments,
  loading,
  currentUser,
  onSelectAssessment,
  onViewReport,
  onOpenBatchOnboarding,
  onRefreshAssessments,
}: AssessmentsListViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | AssessmentStage>('all');

  // Slide-over drawer for editable Department, Tags & Audit Timeline
  const [drawerItem, setDrawerItem] = useState<ClientAssessment | null>(null);
  const [editDept, setEditDept] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaSavedMsg, setMetaSavedMsg] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (!drawerItem) return;
    setEditDept(drawerItem.department || '');
    setEditTags(drawerItem.tags || []);
    setNewTagInput('');
    setMetaSavedMsg(null);
    setLoadingLogs(true);
    AssessmentRepository.listAuditLogs(drawerItem.id)
      .then(setAuditLogs)
      .catch(() => setAuditLogs([]))
      .finally(() => setLoadingLogs(false));
  }, [drawerItem?.id]);

  const handleAddTag = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setEditTags((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned].slice(0, 12)));
    setNewTagInput('');
  };

  const handleSaveMeta = async () => {
    if (!drawerItem) return;
    setSavingMeta(true);
    setMetaSavedMsg(null);
    try {
      await AssessmentRepository.updateAssessmentMeta(
        drawerItem.id,
        { department: editDept, tags: editTags },
        currentUser
      );
      await onRefreshAssessments();
      const refreshedLogs = await AssessmentRepository.listAuditLogs(drawerItem.id);
      setAuditLogs(refreshedLogs);
      setMetaSavedMsg('Saved department & tags');
      setDrawerItem((prev) =>
        prev ? { ...prev, department: editDept.trim() || undefined, tags: editTags } : prev
      );
    } finally {
      setSavingMeta(false);
    }
  };

  const filtered = assessments.filter((a) => {
    const matchesStage = stageFilter === 'all' || a.stage === stageFilter;
    const term = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !term ||
      a.clientName.toLowerCase().includes(term) ||
      a.clientCode.toLowerCase().includes(term) ||
      a.birthPlace.toLowerCase().includes(term) ||
      (a.department || '').toLowerCase().includes(term) ||
      (a.tags || []).some((t) => t.toLowerCase().includes(term));
    return matchesStage && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            IT Dossiers &amp; Processing Queue
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Open any client dossier to verify modules, manage department/tags, inspect history, or view reports.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenBatchOnboarding}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Client Upload</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Clients</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {assessments.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Ready for IT / Processing</div>
          <div className="mt-1 text-2xl font-semibold text-[#1E3A5F] tabular-nums">
            {
              assessments.filter(
                (a) =>
                  a.stage === 'onboarding_verified' ||
                  a.stage === 'intake' ||
                  a.stage === 'skill_verification'
              ).length
            }
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Reports Generated</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {assessments.filter((a) => a.stage === 'core_locked' || a.stage === 'finalized').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Delivered &amp; Counselled</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {assessments.filter((a) => a.deliveryStatus === 'emailed' || a.deliveryStatus === 'counselled').length}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="relative w-full lg:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, ID, dept, tag..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {(
              [
                'all',
                'client_submitted',
                'onboarding_verified',
                'skill_verification',
                'core_locked',
                'finalized',
              ] as const
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStageFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  stageFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Cases' : STAGE_LABEL[tab]}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              No matching client dossiers
            </p>
            <p className="mt-1 text-xs text-slate-500">
              New client submissions appear here once registered or onboarded.
            </p>
            <button
              type="button"
              onClick={onOpenBatchOnboarding}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Onboard Client</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Client ID</th>
                  <th className="py-2.5 px-4">Client &amp; Tags</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4 text-right">Confirmed</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-4">Delivery</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((item) => {
                  const stageMeta = STAGE_META[item.stage];
                  const payment = item.paymentStatus || 'pending';
                  const delivery = item.deliveryStatus || 'not_sent';
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectAssessment(item)}
                      className="group hover:bg-slate-50/90 cursor-pointer transition-colors duration-150"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.clientCode}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{item.clientName}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {item.birthDate} · {item.birthPlace}
                          </span>
                          {(item.tags || []).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 rounded border border-slate-200"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${
                            item.department
                              ? 'bg-sky-50 text-[#1E3A5F] border-sky-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          {item.department || 'Auto'}
                        </span>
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
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {item.skillsConfirmedCount}/5
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all duration-200 group-hover:-translate-y-px group-hover:shadow-sm ${stageMeta.container}`}
                        >
                          <StatusDot colorClass={stageMeta.dot} pulse={stageMeta.pulse} />
                          <span>{STAGE_LABEL[item.stage]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all duration-200 ${DELIVERY_STYLE[delivery]}`}
                        >
                          <StatusDot
                            colorClass={
                              delivery === 'counselled'
                                ? 'bg-emerald-600'
                                : delivery === 'emailed'
                                  ? 'bg-[#1E3A5F]'
                                  : 'bg-slate-400'
                            }
                          />
                          <span>{DELIVERY_LABEL[delivery]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            title="Edit department, tags & view history"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerItem(item);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                          >
                            <History className="w-3 h-3" />
                            <span>Details</span>
                          </button>
                          {onViewReport && (item.stage === 'core_locked' || item.stage === 'finalized') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewReport(item);
                              }}
                              className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                            >
                              Report
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectAssessment(item);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline whitespace-nowrap"
                          >
                            <span>Open</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Dossier Details, Department, Tags & Change History Drawer */}
      {drawerItem && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]"
          onClick={() => setDrawerItem(null)}
        >
          <aside
            className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono text-slate-500">{drawerItem.clientCode}</p>
                <h2 className="text-base font-semibold text-slate-900">
                  {drawerItem.clientName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Department */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Building2 className="w-3.5 h-3.5 text-[#1E3A5F]" />
                  <span>Practice Department</span>
                </label>
                <input
                  type="text"
                  list="ekasa-dept-presets"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  placeholder="Leave blank to derive from stage..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
                />
                <datalist id="ekasa-dept-presets">
                  {DEPARTMENT_PRESETS.map((dept) => (
                    <option key={dept} value={dept} />
                  ))}
                </datalist>
                <div className="flex flex-wrap gap-1.5">
                  {DEPARTMENT_PRESETS.slice(0, 5).map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setEditDept(dept)}
                      className={`px-2 py-0.5 text-[11px] rounded-full border transition-colors ${
                        editDept === dept
                          ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tags */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Tag className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Custom Tags</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag(newTagInput);
                      }
                    }}
                    placeholder="Add tag & press Enter..."
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTag(newTagInput)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Add
                  </button>
                </div>

                {editTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {editTags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium bg-teal-50 text-teal-800 border border-teal-200 rounded-full"
                      >
                        <span>{t}</span>
                        <button
                          type="button"
                          onClick={() => setEditTags((prev) => prev.filter((item) => item !== t))}
                          className="hover:text-teal-950"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-1">
                  {TAG_PRESETS.filter((p) => !editTags.includes(p)).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleAddTag(preset)}
                      className="px-2 py-0.5 text-[10px] text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-full hover:text-slate-800 hover:border-slate-400"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() => void handleSaveMeta()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingMeta ? 'Saving...' : 'Save Department & Tags'}</span>
                </button>
                {metaSavedMsg && (
                  <span className="text-xs font-medium text-emerald-700">{metaSavedMsg}</span>
                )}
              </div>

              {/* Change History Timeline */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  <span>Change History Timeline</span>
                </div>

                {loadingLogs ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
                    ))}
                  </div>
                ) : auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No activity recorded yet for this client dossier.
                  </p>
                ) : (
                  <ol className="relative border-l border-slate-200 ml-2 space-y-4">
                    {auditLogs.map((log, idx) => (
                      <li key={log.id || idx} className="ml-4">
                        <span className="absolute -left-[5px] mt-1 w-2.5 h-2.5 rounded-full bg-[#1E3A5F] ring-2 ring-white" />
                        <p className="text-xs font-medium text-slate-900">{log.detail}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {log.actorName} · {log.action.replace(/_/g, ' ')}
                          {log.createdAt ? ` · ${formatLogTime(log.createdAt)}` : ''}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

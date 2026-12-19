import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Search,
  UserCheck,
  ArrowRight,
  AlertCircle,
  Image as ImageIcon,
  Eye,
  X,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type {
  AssessmentMediaId,
  AssessmentMediaRecord,
  ClientAssessment,
  PaymentStatus,
  StaffDirectoryEntry,
  TeamMember,
} from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { compressImageFile } from '../utils/imageCompression';

interface EmployeeOnboardingViewProps {
  assessments: ClientAssessment[];
  staffDirectory: StaffDirectoryEntry[];
  currentUser: TeamMember;
  initialSelectedId?: string | null;
  onRefreshAssessments: () => Promise<void>;
  onOpenInItWorkbench?: (assessment: ClientAssessment) => void;
}

const MEDIA_SLOTS: Array<{ id: AssessmentMediaId; label: string }> = [
  { id: 'face', label: 'Face Portrait' },
  { id: 'palm_front', label: 'Right Palm' },
  { id: 'palm_secondary', label: 'Left Palm' },
  { id: 'handwriting', label: 'Handwriting' },
  { id: 'genius_insights', label: 'Genius Insights' },
];

export function EmployeeOnboardingView({
  assessments,
  staffDirectory,
  currentUser,
  initialSelectedId,
  onRefreshAssessments,
  onOpenInItWorkbench,
}: EmployeeOnboardingViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'pending_onboarding' | 'verified' | 'all'>('pending_onboarding');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId || assessments.find((a) => a.stage === 'client_submitted')?.id || assessments[0]?.id || null
  );

  const selected = assessments.find((a) => a.id === selectedId) || null;

  const [clientName, setClientName] = useState(selected?.clientName || '');
  const [clientCode, setClientCode] = useState(selected?.clientCode || '');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(selected?.paymentStatus || 'pending');
  const [paymentRef, setPaymentRef] = useState(selected?.paymentRef || '');
  const [assignedCounsellorUid, setAssignedCounsellorUid] = useState(selected?.assignedCounsellorUid || '');
  const [clientEmail, setClientEmail] = useState(selected?.clientEmail || '');
  const [clientPhone, setClientPhone] = useState(selected?.clientPhone || '');
  const [anniversaryDate, setAnniversaryDate] = useState(selected?.anniversaryDate || '');
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<AssessmentMediaId | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [mediaMap, setMediaMap] = useState<Partial<Record<AssessmentMediaId, AssessmentMediaRecord>>>({});
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [zoomedMedia, setZoomedMedia] = useState<AssessmentMediaRecord | null>(null);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      const target = assessments.find((a) => a.id === initialSelectedId);
      if (target && target.onboardingVerified) {
        setFilterMode('all');
      }
    }
  }, [initialSelectedId, assessments]);

  // Auto-select first available client when assessments load for the first time
  useEffect(() => {
    if (!selectedId && assessments.length > 0) {
      const next = assessments.find((a) => a.stage === 'client_submitted') || assessments[0];
      if (next) setSelectedId(next.id);
    }
  }, [assessments, selectedId]);

  // Keep form fields synchronized whenever selected assessment changes
  useEffect(() => {
    if (!selected) {
      setMediaMap({});
      return;
    }
    const suggestedCode =
      !selected.clientCode || selected.clientCode === 'PENDING'
        ? `APW-EKS-${new Date().getFullYear()}-${selected.id.slice(-5).toUpperCase()}`
        : selected.clientCode;
    setClientName(selected.clientName || '');
    setClientCode(suggestedCode);
    setPaymentStatus(selected.paymentStatus || 'pending');
    setPaymentRef(selected.paymentRef || '');
    setAssignedCounsellorUid(selected.assignedCounsellorUid || '');
    setClientEmail(selected.clientEmail || '');
    setClientPhone(selected.clientPhone || '');
    setAnniversaryDate(selected.anniversaryDate || '');

    let cancelled = false;
    setLoadingMedia(true);
    AssessmentRepository.getAssessmentMedia(selected.id)
      .then((records) => {
        if (!cancelled) setMediaMap(records);
      })
      .catch(() => {
        if (!cancelled) setMediaMap({});
      })
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected?.id]);

  const selectRecord = (a: ClientAssessment) => {
    setSelectedId(a.id);
    setFeedback(null);
    setError(null);
  };

  const counsellors = staffDirectory.filter(
    (s) => s.status === 'active' && (s.role === 'counsellor' || s.role === 'admin' || s.role === 'super_admin')
  );

  const filtered = assessments.filter((a) => {
    const matchesTab =
      filterMode === 'all'
        ? true
        : filterMode === 'pending_onboarding'
          ? a.stage === 'client_submitted' || !a.onboardingVerified
          : Boolean(a.onboardingVerified);
    const term = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !term ||
      a.clientName.toLowerCase().includes(term) ||
      a.clientCode.toLowerCase().includes(term) ||
      (a.clientEmail || '').toLowerCase().includes(term) ||
      (a.clientPhone || '').toLowerCase().includes(term);
    return matchesTab && matchesSearch;
  });

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAssessments();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveOnboarding = async (verifyAndForward: boolean) => {
    if (!selected) return;
    setError(null);
    setFeedback(null);

    const trimmedCode = clientCode.trim().toUpperCase();
    if (!trimmedCode || trimmedCode === 'PENDING') {
      setError('Assign an official Client ID (e.g. APW-EKS-2026-...) before saving.');
      return;
    }

    if (verifyAndForward && paymentStatus === 'pending') {
      setError('Update Payment Status to Paid or Verified before forwarding to IT Processing.');
      return;
    }

    setSaving(true);
    try {
      await AssessmentRepository.verifyOnboardingAndPayment(
        selected.id,
        {
          clientName: clientName.trim() || selected.clientName,
          clientCode: trimmedCode,
          paymentStatus: verifyAndForward && paymentStatus === 'paid' ? 'verified' : paymentStatus,
          paymentRef: paymentRef.trim(),
          onboardingVerified: verifyAndForward ? true : Boolean(selected.onboardingVerified),
          assignedCounsellorUid: assignedCounsellorUid || selected.assignedCounsellorUid,
          clientEmail: clientEmail.trim(),
          clientPhone: clientPhone.trim(),
          anniversaryDate: anniversaryDate.trim(),
        },
        currentUser
      );
      await onRefreshAssessments();
      setFeedback(
        verifyAndForward
          ? `Client ${trimmedCode} onboarded & verified. Ready for Report Generation.`
          : `Client ${trimmedCode} details saved.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update onboarding details.');
    } finally {
      setSaving(false);
    }
  };

  const handleCrmMediaUpload = async (mediaId: AssessmentMediaId, file: File | undefined) => {
    if (!selected || !file) return;
    setError(null);
    setFeedback(null);
    setUploadingSlot(mediaId);
    try {
      const compressed = await compressImageFile(file, 960, 0.8);
      await AssessmentRepository.saveAssessmentMediaItem(selected.id, {
        mediaId,
        fileName: compressed.fileName,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
      });
      setMediaMap((prev) => ({
        ...prev,
        [mediaId]: {
          mediaId,
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          dataUrl: compressed.dataUrl,
          uploadedAt: new Date().toISOString(),
        },
      }));
      setFeedback(`Saved "${compressed.fileName}" directly to ${selected.clientName}'s dossier.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save uploaded image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const uploadedMediaCount = MEDIA_SLOTS.filter((slot) => Boolean(mediaMap[slot.id])).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            CRM &amp; Client Onboarding
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify submitted client details, upload or inspect diagnostic photos, confirm payment, and launch report generation.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void handleManualRefresh()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 self-start sm:self-auto whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Queue'}</span>
        </button>
      </div>

      {/* Queue Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Awaiting Onboarding</div>
          <div className="mt-1 text-2xl font-semibold text-amber-700 tabular-nums">
            {assessments.filter((a) => a.stage === 'client_submitted' || !a.onboardingVerified).length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Payment Verified</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums">
            {assessments.filter((a) => a.paymentStatus === 'verified').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Onboarded / Ready for IT</div>
          <div className="mt-1 text-2xl font-semibold text-[#1E3A5F] tabular-nums">
            {assessments.filter((a) => a.onboardingVerified).length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Firm Clients</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {assessments.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Queue Table */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, phone, email, or Client ID..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['pending_onboarding', 'verified', 'all'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`flex-1 py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    filterMode === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'pending_onboarding'
                    ? 'Needs Onboarding'
                    : tab === 'verified'
                      ? 'Onboarded'
                      : 'All Clients'}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No clients match the current filter.
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = item.id === selected?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectRecord(item)}
                    className={`w-full text-left p-4 transition-colors flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-slate-900 truncate">
                          {item.clientName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono text-xs text-slate-500">
                          {item.clientCode}
                        </span>
                        {item.inviteToken && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-[11px] font-medium text-teal-700">Form Link</span>
                          </>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {item.clientPhone || '—'} · {item.clientEmail || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
                        {item.birthDate} · {item.birthTime} · {item.birthPlace}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-semibold ${
                          item.paymentStatus === 'verified'
                            ? 'text-emerald-700'
                            : item.paymentStatus === 'paid'
                              ? 'text-[#1E3A5F]'
                              : 'text-amber-700'
                        }`}
                      >
                        {(item.paymentStatus || 'pending').toUpperCase()}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.onboardingVerified ? 'Onboarded' : 'Needs Review'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Verification, Client Media Vault & Client ID Assignment */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {!selected ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a client from the CRM queue to inspect uploaded data, attach missing photos, and verify onboarding.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {selected.clientName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    <span className="capitalize">{selected.gender}</span> · DOB {selected.birthDate} · TOB {selected.birthTime} · {selected.birthPlace}
                    {selected.inviteToken ? ' · Submitted via Form Link' : ''}
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-[#1E3A5F] tabular-nums">
                  {selected.stage.replace('_', ' ')}
                </span>
              </div>

              {error && (
                <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {feedback && (
                <div className="p-3 rounded-md bg-teal-50 border border-teal-200 text-xs text-teal-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{feedback}</span>
                  </div>
                  {selected.onboardingVerified && onOpenInItWorkbench && (
                    <button
                      type="button"
                      onClick={() => onOpenInItWorkbench(selected)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A5F] rounded hover:bg-[#162C49]"
                    >
                      <span>Start Report Generation</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {/* Interactive 5-Slot Diagnostic Media Vault (View + Upload/Replace directly to Firestore) */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <ImageIcon className="w-4 h-4 text-[#1E3A5F]" />
                    <span>Saved Diagnostic Media ({uploadedMediaCount}/5)</span>
                  </div>
                  {loadingMedia && (
                    <span className="text-[11px] text-slate-500">Loading photos...</span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {MEDIA_SLOTS.map(({ id, label }) => {
                    const record = mediaMap[id];
                    const isImage = Boolean(record?.dataUrl.startsWith('data:image/'));
                    const isUploading = uploadingSlot === id;
                    return (
                      <div
                        key={id}
                        className="bg-slate-50/70 border border-slate-200 rounded-md overflow-hidden flex flex-col justify-between"
                      >
                        {record && isImage ? (
                          <button
                            type="button"
                            onClick={() => setZoomedMedia(record)}
                            className="group relative aspect-square w-full bg-slate-100 overflow-hidden"
                            title={`Inspect ${label}`}
                          >
                            <img
                              src={record.dataUrl}
                              alt={label}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/35 transition-colors flex items-center justify-center">
                              <Eye className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </button>
                        ) : (
                          <div className="aspect-square w-full bg-slate-100/70 flex items-center justify-center p-2 text-center text-[11px] text-slate-400">
                            {record ? 'File Attached' : 'Not Uploaded'}
                          </div>
                        )}
                        <div className="p-2 border-t border-slate-200 bg-white space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-800 truncate">
                            {label}
                          </div>
                          <label className="inline-flex w-full items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium text-[#1E3A5F] bg-slate-50 border border-slate-200 rounded cursor-pointer hover:bg-slate-100">
                            <Upload className="w-3 h-3" />
                            <span>{isUploading ? 'Saving...' : record ? 'Replace' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={isUploading}
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                void handleCrmMediaUpload(id, f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Onboarding & Payment Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client Full Name
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      Official Client ID *
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setClientCode(
                          `APW-EKS-${new Date().getFullYear()}-${selected.id.slice(-5).toUpperCase()}`
                        )
                      }
                      className="text-[11px] font-medium text-[#1E3A5F] hover:underline"
                    >
                      Auto-Generate ID
                    </button>
                  </div>
                  <input
                    type="text"
                    value={clientCode}
                    onChange={(e) => setClientCode(e.target.value)}
                    placeholder="APW-EKS-2026-..."
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Status *
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="pending">Pending Payment</option>
                    <option value="paid">Paid (Client Submitted Proof)</option>
                    <option value="verified">Verified (Accounts Confirmed)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Reference / Transaction ID
                  </label>
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="UPI Ref / Razorpay ID / Receipt #"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assigned Counsellor
                  </label>
                  <select
                    value={assignedCounsellorUid}
                    onChange={(e) => setAssignedCounsellorUid(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Select Counsellor...</option>
                    {counsellors.map((c) => (
                      <option key={c.uid} value={c.uid}>
                        {c.displayName} ({c.role.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client Email
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client Phone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Anniversary Date (For Reminder Alerts)
                  </label>
                  <input
                    type="date"
                    value={anniversaryDate}
                    onChange={(e) => setAnniversaryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveOnboarding(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Save Draft Changes</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {selected.onboardingVerified && onOpenInItWorkbench && (
                    <button
                      type="button"
                      onClick={() => onOpenInItWorkbench(selected)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
                    >
                      <span>Start Report Generation</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveOnboarding(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>
                      {saving
                        ? 'Verifying...'
                        : selected.onboardingVerified
                          ? 'Re-Save & Keep Verified'
                          : 'Verify Payment & Onboard Client'}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lightbox Image Inspection Modal */}
      {zoomedMedia && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setZoomedMedia(null)}
        >
          <div
            className="bg-white rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {MEDIA_SLOTS.find((s) => s.id === zoomedMedia.mediaId)?.label || zoomedMedia.mediaId}
                </div>
                <div className="text-xs text-slate-500 font-mono">{zoomedMedia.fileName}</div>
              </div>
              <button
                type="button"
                onClick={() => setZoomedMedia(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close image preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex-1 overflow-auto flex items-center justify-center">
              <img
                src={zoomedMedia.dataUrl}
                alt={zoomedMedia.fileName}
                className="max-w-full max-h-[72vh] object-contain rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


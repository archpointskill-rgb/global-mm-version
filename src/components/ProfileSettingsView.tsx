import { useEffect, useState } from 'react';
import {
  User,
  FileText,
  Upload,
  Save,
  Download,
  CheckCircle2,
  AlertCircle,
  Palette,
  DatabaseBackup,
  RotateCcw,
} from 'lucide-react';
import type { TeamMember, TeamMemberCV } from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import {
  loadPracticeBranding,
  resetPracticeBranding,
  savePracticeBranding,
  type PracticeBranding,
} from '../services/BrandingService';
import { LocalBackendAdapter } from '../services/LocalBackendAdapter';

interface ProfileSettingsViewProps {
  currentUser: TeamMember;
  onProfileUpdated: (updated: TeamMember) => void;
  onDataRestored?: () => Promise<void>;
}

export function ProfileSettingsView({
  currentUser,
  onProfileUpdated,
  onDataRestored,
}: ProfileSettingsViewProps) {
  const [displayName, setDisplayName] = useState(currentUser.displayName || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [designation, setDesignation] = useState(currentUser.designation || '');
  const [specialty, setSpecialty] = useState(currentUser.specialty || '');
  const [qualifications, setQualifications] = useState(currentUser.qualifications || '');
  const [experienceYears, setExperienceYears] = useState(currentUser.experienceYears ?? 0);
  const [bio, setBio] = useState(currentUser.bio || '');

  const [cvFileName, setCvFileName] = useState(currentUser.cvFileName || '');
  const [cvMimeType, setCvMimeType] = useState('text/plain');
  const [cvSummaryText, setCvSummaryText] = useState('');
  const [loadedCv, setLoadedCv] = useState<TeamMemberCV | null>(null);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Practice Branding state
  const [branding, setBranding] = useState<PracticeBranding>(() => loadPracticeBranding());
  const [brandingMsg, setBrandingMsg] = useState<string | null>(null);

  // Local JSON Backup & Restore state
  const [stats, setStats] = useState(() => LocalBackendAdapter.getWorkspaceStats());
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    payload: unknown;
    assessmentCount: number;
    reportCount: number;
  } | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(currentUser.displayName || '');
    setPhone(currentUser.phone || '');
    setDesignation(currentUser.designation || '');
    setSpecialty(currentUser.specialty || '');
    setQualifications(currentUser.qualifications || '');
    setExperienceYears(currentUser.experienceYears ?? 0);
    setBio(currentUser.bio || '');
    setCvFileName(currentUser.cvFileName || '');

    AssessmentRepository.getMemberCV(currentUser.uid)
      .then((cv) => {
        setLoadedCv(cv);
        if (cv) {
          setCvFileName(cv.fileName);
          setCvMimeType(cv.mimeType || 'text/plain');
          setCvSummaryText(cv.summaryText);
        }
      })
      .catch(() => {
        // CV not uploaded yet
      });
  }, [currentUser.uid]);

  const handleCvUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setCvFileName(file.name);
    setCvMimeType(file.type || 'text/plain');

    if (
      file.type.startsWith('text/') ||
      /\.(txt|md|csv|json|rtf)$/i.test(file.name)
    ) {
      const txt = await file.text();
      setCvSummaryText(txt.slice(0, 12000));
    } else {
      setCvSummaryText(
        `Uploaded CV document: ${file.name} (${Math.round(file.size / 1024)} KB) on ${new Date().toLocaleDateString()}.\n\n[Paste structured career summary or highlights below so HR & Super Admin can review your credentials inside the portal.]`
      );
    }
  };

  const handleDownloadCvSummary = () => {
    const content = cvSummaryText || `${displayName}\n${designation}\n${qualifications}\n\n${bio}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${displayName.replace(/\s+/g, '_')}_CV.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (!displayName.trim()) {
      setError('Full Name is required.');
      return;
    }

    setSaving(true);
    try {
      const hasCv = Boolean(cvFileName.trim() || cvSummaryText.trim());
      await AssessmentRepository.saveOwnProfileAndCV(
        currentUser.uid,
        {
          displayName: displayName.trim(),
          phone: phone.trim(),
          designation: designation.trim(),
          specialty: specialty.trim(),
          qualifications: qualifications.trim(),
          bio: bio.trim(),
          experienceYears: Number(experienceYears) || 0,
          ...(cvFileName.trim() ? { cvFileName: cvFileName.trim() } : {}),
        },
        hasCv
          ? {
              fileName: cvFileName.trim() || `${displayName.trim()}_CV.txt`,
              mimeType: cvMimeType,
              summaryText: cvSummaryText.trim(),
            }
          : undefined
      );

      onProfileUpdated({
        ...currentUser,
        displayName: displayName.trim(),
        phone: phone.trim(),
        designation: designation.trim(),
        specialty: specialty.trim(),
        qualifications: qualifications.trim(),
        bio: bio.trim(),
        experienceYears: Number(experienceYears) || 0,
        cvFileName: cvFileName.trim(),
      });
      setFeedback('Personal details and CV saved to your Firebase practitioner profile.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Personal Profile Settings &amp; CV Record
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Maintain your Arch Point Wellness Pvt. Ltd. contact information, role credentials, qualifications, and curriculum vitae.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-md bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Personal Details ({currentUser.email})
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 uppercase">
              Role: {currentUser.role.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone / WhatsApp
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Senior EKASA Counsellor"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department Specialty
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g. Vedic Astrology & Career Counselling"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qualifications / Certifications
              </label>
              <input
                type="text"
                value={qualifications}
                onChange={(e) => setQualifications(e.target.value)}
                placeholder="M.Sc Psychology, Certified EKASA Analyst"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Years of Experience
              </label>
              <input
                type="number"
                min={0}
                max={70}
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Professional Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Summary of clinical, wellness, or analytical expertise..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        {/* CV Management Section */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1E3A5F]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Curriculum Vitae (CV) Upload &amp; Record
                </h2>
                <p className="text-xs text-slate-500">
                  {loadedCv
                    ? `Active CV saved: ${loadedCv.fileName}`
                    : 'Upload a CV file (.txt, .md, .pdf, .docx) or enter your structured CV text below.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {(cvSummaryText || loadedCv) && (
                <button
                  type="button"
                  onClick={handleDownloadCvSummary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CV</span>
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{cvFileName ? 'Replace CV File' : 'Upload CV File'}</span>
                <input
                  type="file"
                  accept=".txt,.md,.pdf,.doc,.docx,.rtf"
                  className="hidden"
                  onChange={(e) => void handleCvUpload(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CV Document Title / File Name
              </label>
              <input
                type="text"
                value={cvFileName}
                onChange={(e) => setCvFileName(e.target.value)}
                placeholder="e.g. Dr_Sharma_CV_2026.pdf"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CV Contents / Experience &amp; Education Summary
              </label>
              <textarea
                rows={7}
                value={cvSummaryText}
                onChange={(e) => setCvSummaryText(e.target.value)}
                placeholder="Paste or edit your full CV experience, education, and certifications..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md leading-relaxed"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Profile & CV...' : 'Save Profile & CV'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Practice Report Branding Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#1E3A5F]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Report Branding &amp; Theme</h2>
              <p className="text-xs text-slate-500">
                Customize the practice name, accent color, logo, and footer used on A4 reports and 1-page snapshots.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setBranding(resetPracticeBranding());
              setBrandingMsg('Reset to default EKASA branding.');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Practice Name</label>
            <input
              type="text"
              value={branding.practiceName}
              onChange={(e) => setBranding((b) => ({ ...b, practiceName: e.target.value }))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Accent Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={branding.accentColor}
                onChange={(e) => setBranding((b) => ({ ...b, accentColor: e.target.value }))}
                className="w-9 h-9 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                value={branding.accentColor}
                onChange={(e) => setBranding((b) => ({ ...b, accentColor: e.target.value }))}
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Tagline / Subtitle</label>
            <input
              type="text"
              value={branding.tagline}
              onChange={(e) => setBranding((b) => ({ ...b, tagline: e.target.value }))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Footer Attribution</label>
            <input
              type="text"
              value={branding.footerText}
              onChange={(e) => setBranding((b) => ({ ...b, footerText: e.target.value }))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3">
            {branding.logoDataUrl && (
              <img
                src={branding.logoDataUrl}
                alt="Practice logo preview"
                className="w-10 h-10 object-contain rounded border border-slate-200 bg-slate-50 p-1"
              />
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{branding.logoDataUrl ? 'Replace Logo' : 'Upload Logo (PNG/SVG/JPG)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    setBranding((b) => ({ ...b, logoDataUrl: String(reader.result || '') }));
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {branding.logoDataUrl && (
              <button
                type="button"
                onClick={() => setBranding((b) => ({ ...b, logoDataUrl: undefined }))}
                className="text-xs text-rose-700 hover:underline"
              >
                Remove
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {brandingMsg && <span className="text-xs font-medium text-emerald-700">{brandingMsg}</span>}
            <button
              type="button"
              onClick={() => {
                setBranding(savePracticeBranding(branding));
                setBrandingMsg('Branding saved for all report exports.');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Branding</span>
            </button>
          </div>
        </div>
      </div>

      {/* Local JSON Backup & Restore Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <DatabaseBackup className="w-4 h-4 text-[#0F766E]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Local Workspace Backup &amp; Restore
              </h2>
              <p className="text-xs text-slate-500">
                Sign-in is currently disconnected (local mode). Export a full JSON snapshot to protect or move your client data.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const backup = LocalBackendAdapter.exportWorkspaceBackup();
              const blob = new Blob([JSON.stringify(backup, null, 2)], {
                type: 'application/json;charset=utf-8',
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `ekasa-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
              setStats(LocalBackendAdapter.getWorkspaceStats());
              setBackupError(null);
              setBackupMsg('Downloaded complete workspace backup (.json).');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-md hover:bg-[#0D625B]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Backup (.json)</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          {[
            { label: 'Dossiers', value: stats.assessments },
            { label: 'Locked Reports', value: stats.reports },
            { label: 'Skill Sets', value: stats.skills },
            { label: 'Audit Entries', value: stats.logs },
          ].map((stat) => (
            <div key={stat.label} className="bg-slate-50 border border-slate-200 rounded-md p-3">
              <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Select Backup JSON...</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBackupError(null);
                  setBackupMsg(null);
                  try {
                    const parsed = JSON.parse(await file.text()) as {
                      workspace?: { assessments?: unknown[]; reports?: Record<string, unknown> };
                    };
                    if (!parsed.workspace || !Array.isArray(parsed.workspace.assessments)) {
                      throw new Error('This file is not a valid EKASA workspace backup.');
                    }
                    setPendingBackup({
                      fileName: file.name,
                      payload: parsed,
                      assessmentCount: parsed.workspace.assessments.length,
                      reportCount: parsed.workspace.reports
                        ? Object.keys(parsed.workspace.reports).length
                        : 0,
                    });
                  } catch (err) {
                    setPendingBackup(null);
                    setBackupError(err instanceof Error ? err.message : 'Unable to parse backup JSON.');
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
            </label>

            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`px-2.5 py-1 rounded font-medium ${
                  restoreMode === 'merge' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Merge
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`px-2.5 py-1 rounded font-medium ${
                  restoreMode === 'replace' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Replace All
              </button>
            </div>
          </div>

          {pendingBackup && (
            <div className="flex flex-wrap items-center gap-2 bg-sky-50 border border-sky-200 rounded-md px-3 py-2 text-xs">
              <span className="text-slate-800">
                <strong>{pendingBackup.fileName}</strong>: {pendingBackup.assessmentCount} dossier(s),{' '}
                {pendingBackup.reportCount} report(s)
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = LocalBackendAdapter.importWorkspaceBackup(
                      pendingBackup.payload,
                      restoreMode
                    );
                    setPendingBackup(null);
                    setStats(LocalBackendAdapter.getWorkspaceStats());
                    setBranding(loadPracticeBranding());
                    setBackupError(null);
                    setBackupMsg(
                      `Restored ${res.assessmentsImported} dossier(s) and ${res.reportsImported} report(s) (${restoreMode}).`
                    );
                    if (onDataRestored) await onDataRestored();
                  } catch (err) {
                    setBackupError(err instanceof Error ? err.message : 'Restore failed.');
                  }
                }}
                className="px-2.5 py-1 font-semibold text-white bg-[#1E3A5F] rounded hover:bg-[#162C49]"
              >
                Confirm {restoreMode === 'merge' ? 'Merge' : 'Replace'}
              </button>
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {backupError && (
          <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {backupError}
          </div>
        )}
        {backupMsg && (
          <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {backupMsg}
          </div>
        )}
      </div>
    </div>
  );
}

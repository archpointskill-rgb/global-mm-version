import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  BookOpen,
  Layers,
  Database,
  ClipboardCheck,
  Upload,
  Save,
  CheckCircle2,
  AlertCircle,
  FileArchive,
  RefreshCw,
  FolderSync,
} from 'lucide-react';
import { ApiClient, type SkillDefinitionSummary } from '../services/ApiClient';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { getCachedWorkspaceAccessToken } from '../services/firebase';
import { EKASA_MODULES_M1_TO_M9, type SkillId, type TeamMember } from '../types/ekasa';

type DocTab = 'rulebooks' | 'skills_editor' | 'er_diagram' | 'sop';

interface SkillsReferenceViewProps {
  currentUser: TeamMember;
  isCloudSignedIn: boolean;
  canEditSkillsOverride?: boolean;
}

const SKILL_IDS: SkillId[] = ['face', 'palm', 'handwriting', 'astrology', 'voice', 'chakra'];

export function SkillsReferenceView({
  currentUser,
  isCloudSignedIn,
  canEditSkillsOverride,
}: SkillsReferenceViewProps) {
  const [activeTab, setActiveTab] = useState<DocTab>('rulebooks');
  const [definitions, setDefinitions] = useState<Record<SkillId, SkillDefinitionSummary> | null>(null);
  const [selectedId, setSelectedId] = useState<SkillId>('face');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Editor state
  const [editVersion, setEditVersion] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editMethodology, setEditMethodology] = useState('');
  const [editChecksText, setEditChecksText] = useState('');
  const [editMarkdown, setEditMarkdown] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);
  const [zipImportSummary, setZipImportSummary] = useState<string | null>(null);
  const [driveFolderUrl, setDriveFolderUrl] = useState(
    'https://drive.google.com/drive/u/1/folders/104YEnzZQwqklbKpuO-npgPoU88xj1raA'
  );
  const [syncingDrive, setSyncingDrive] = useState(false);

  const canEditSkills =
    canEditSkillsOverride ?? ['super_admin', 'admin', 'it_processor'].includes(currentUser.role);

  useEffect(() => {
    ApiClient.getSkillDefinitions()
      .then((defs) => {
        setDefinitions(defs);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load skill rules.'));
  }, []);

  useEffect(() => {
    const def = definitions?.[selectedId];
    if (!def) return;
    setEditVersion(def.version);
    setEditTitle(def.title);
    setEditMethodology(def.methodology);
    setEditChecksText(def.mandatoryChecks.join('\n'));
    setEditMarkdown(def.markdownRulebook);
  }, [selectedId, definitions]);

  const current = definitions?.[selectedId];

  const handleSaveSkillEdit = async () => {
    if (!current || !canEditSkills) return;
    setError(null);
    setStatusMessage(null);
    setSavingSkill(true);
    try {
      const checks = editChecksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const updated = await ApiClient.overrideSkillDefinition({
        skillId: selectedId,
        version: editVersion.trim() || current.version,
        title: editTitle.trim() || current.title,
        methodology: editMethodology.trim() || current.methodology,
        mandatoryChecks: checks.length > 0 ? checks : current.mandatoryChecks,
        markdownRulebook: editMarkdown,
      });

      if (isCloudSignedIn) {
        await AssessmentRepository.saveSkillVersion(
          {
            id: selectedId,
            title: updated.title,
            methodology: updated.methodology,
            version: updated.version,
            sourceFramework: updated.sourceFramework,
            mandatoryChecks: updated.mandatoryChecks,
            outputContract: updated.outputContract,
            markdownRulebook: updated.markdownRulebook,
          },
          currentUser
        );
      }

      setDefinitions((prev) => (prev ? { ...prev, [selectedId]: updated } : prev));
      setStatusMessage(
        `Saved ${updated.title} v${updated.version} to live runtime and Firestore.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save enhanced skill version.');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleZipUpload = async (file: File | undefined) => {
    if (!file || !definitions) return;
    setError(null);
    setStatusMessage(null);
    setZipImportSummary(null);
    setSavingSkill(true);

    try {
      const arrayBuf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuf);
      const updatedIds: SkillId[] = [];
      let matchedSingleMarkdown: string | null = null;

      for (const [entryName, zipObj] of Object.entries(zip.files)) {
        if (zipObj.dir) continue;
        if (!/\.(md|txt)$/i.test(entryName)) continue;

        const content = await zipObj.async('text');
        const lower = entryName.toLowerCase();
        const matchedId = SKILL_IDS.find(
          (id) =>
            lower.includes(id) ||
            (id === 'handwriting' && lower.includes('graphology')) ||
            (id === 'astrology' && lower.includes('vedic'))
        );

        if (matchedId) {
          const base = definitions[matchedId];
          const versionMatch = content.match(/version[:\s]+([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i);
          const nextVer = versionMatch ? versionMatch[1] : `${base.version}-zip`;
          const updated = await ApiClient.overrideSkillDefinition({
            skillId: matchedId,
            version: nextVer,
            title: base.title,
            methodology: base.methodology,
            mandatoryChecks: base.mandatoryChecks,
            markdownRulebook: content.slice(0, 20000),
          });
          if (isCloudSignedIn) {
            await AssessmentRepository.saveSkillVersion(
              {
                id: matchedId,
                title: updated.title,
                methodology: updated.methodology,
                version: updated.version,
                sourceFramework: updated.sourceFramework,
                mandatoryChecks: updated.mandatoryChecks,
                outputContract: updated.outputContract,
                markdownRulebook: updated.markdownRulebook,
              },
              currentUser
            );
          }
          setDefinitions((prev) => (prev ? { ...prev, [matchedId]: updated } : prev));
          updatedIds.push(matchedId);
        } else if (lower.endsWith('skill.md')) {
          matchedSingleMarkdown = content.slice(0, 20000);
        }
      }

      if (updatedIds.length > 0) {
        setZipImportSummary(
          `Extracted and activated ${updatedIds.length} skill module(s) from ZIP: ${updatedIds.map((s) => s.toUpperCase()).join(', ')}.`
        );
      } else if (matchedSingleMarkdown) {
        // Apply generic SKILL.md from zip into the currently selected skill editor
        setEditMarkdown(matchedSingleMarkdown);
        setEditVersion((v) => (v.includes('-zip') ? v : `${v}-zip`));
        setZipImportSummary(
          `Loaded SKILL.md from "${file.name}" into the "${selectedId.toUpperCase()}" editor. Review and click Save Skill Version.`
        );
      } else {
        setError(
          'No .md / SKILL.md files found inside the uploaded ZIP archive.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unpack skills ZIP archive.');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleSyncDriveFolder = async () => {
    if (!canEditSkills || !driveFolderUrl.trim()) return;
    setError(null);
    setStatusMessage(null);
    setZipImportSummary(null);
    setSyncingDrive(true);
    try {
      const token = getCachedWorkspaceAccessToken();
      const res = await ApiClient.syncSkillsFromDriveFolder(driveFolderUrl.trim(), token);
      setDefinitions(res.definitions);
      if (isCloudSignedIn) {
        for (const item of res.synced) {
          const updated = res.definitions[item.skillId];
          if (!updated) continue;
          await AssessmentRepository.saveSkillVersion(
            {
              id: item.skillId,
              title: updated.title,
              methodology: updated.methodology,
              version: updated.version,
              sourceFramework: updated.sourceFramework,
              mandatoryChecks: updated.mandatoryChecks,
              outputContract: updated.outputContract,
              markdownRulebook: updated.markdownRulebook,
            },
            currentUser
          );
        }
      }
      setZipImportSummary(
        `Synced ${res.synced.length} skill rulebook(s) from Google Drive: ${res.synced.map((s) => `${s.skillId.toUpperCase()} (${s.fileName} v${s.version})`).join(', ')}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync skills from Google Drive folder.');
    } finally {
      setSyncingDrive(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Skills Studio, ZIP Upload &amp; Architecture Reference
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect M1–M9 rules, upload enhanced skill ZIP bundles, edit module prompts/versions, and view the ER diagram &amp; SOP.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('rulebooks')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'rulebooks' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            M1–M9 Rulebooks
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('skills_editor')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'skills_editor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Skills Editor &amp; ZIP Upload
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('er_diagram')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'er_diagram' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ER Diagram
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sop')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'sop' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SOP &amp; 3-Day Plan
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {(statusMessage || zipImportSummary) && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-md text-xs text-teal-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage || zipImportSummary}</span>
        </div>
      )}

      {activeTab === 'rulebooks' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              Software Module Allocation (M1–M9)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-slate-200">
              {EKASA_MODULES_M1_TO_M9.map((mod) => (
                <div key={mod.code} className="bg-white p-4">
                  <div className="font-mono text-xs font-semibold text-[#1E3A5F]">{mod.code}</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">{mod.name}</div>
                  <div className="text-xs text-slate-600 mt-1">{mod.scope}</div>
                </div>
              ))}
            </div>
          </div>

          {definitions && current && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
                {(Object.keys(definitions) as SkillId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedId(id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      selectedId === id ? 'bg-slate-100 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-sm font-medium">{definitions[id].title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      v{definitions[id].version} · {definitions[id].methodology}
                    </div>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#1E3A5F]" />
                      <span>{current.title}</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {current.sourceFramework} · Version {current.version}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">SKILL.md</span>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Mandatory Verification Checks
                  </h3>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                    {current.mandatoryChecks.map((chk) => (
                      <li key={chk}>{chk}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-500" />
                    <span>Unified JSON Output Contract</span>
                  </h3>
                  <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3">
                    {current.outputContract.join(' · ')}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Specification Rulebook
                  </h3>
                  <pre className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-4 whitespace-pre-wrap leading-relaxed">
                    {current.markdownRulebook}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'skills_editor' && definitions && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileArchive className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Upload Enhanced Skills ZIP Bundle
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload a <code>.zip</code> archive containing <code>face.md</code>, <code>palm.md</code>, <code>handwriting.md</code>, <code>astrology.md</code>, <code>voice.md</code>, <code>chakra.md</code>, or a module <code>SKILL.md</code> to upgrade diagnostic rules immediately.
                </p>
              </div>
            </div>

            <label
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md whitespace-nowrap shrink-0 ${
                canEditSkills && !savingSkill ? 'hover:bg-[#162C49] cursor-pointer' : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{savingSkill ? 'Processing ZIP...' : 'Upload Skills .ZIP'}</span>
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={!canEditSkills || savingSkill}
                className="hidden"
                onChange={(e) => void handleZipUpload(e.target.files?.[0])}
              />
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="flex items-start gap-3">
              <FolderSync className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Sync Skills Directly from Google Drive Folder
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Import or refresh EKASA skill markdown files (<code>face</code>, <code>palm</code>, <code>handwriting</code>, <code>astrology</code>) directly from your shared Google Drive skills folder.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                disabled={!canEditSkills || syncingDrive}
                value={driveFolderUrl}
                onChange={(e) => setDriveFolderUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
              />
              <button
                type="button"
                disabled={!canEditSkills || syncingDrive || !driveFolderUrl.trim()}
                onClick={() => void handleSyncDriveFolder()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingDrive ? 'animate-spin' : ''}`} />
                <span>{syncingDrive ? 'Syncing Drive Folder...' : 'Sync from Google Drive'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
              {SKILL_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedId(id)}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    selectedId === id ? 'bg-slate-100 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="text-sm font-medium">{definitions[id].title}</div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5">
                    v{definitions[id].version}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              {!canEditSkills && (
                <div className="p-3 bg-slate-100 border border-slate-200 rounded text-xs text-slate-700">
                  Read-only mode. Super Admin can grant the Skills Studio &amp; ZIP Rulebook Upgrade permission checkbox to unlock editing and ZIP uploads.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Module Title
                  </label>
                  <input
                    type="text"
                    disabled={!canEditSkills}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Version Tag
                  </label>
                  <input
                    type="text"
                    disabled={!canEditSkills}
                    value={editVersion}
                    onChange={(e) => setEditVersion(e.target.value)}
                    placeholder="1.2.0"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Methodology Label
                </label>
                <input
                  type="text"
                  disabled={!canEditSkills}
                  value={editMethodology}
                  onChange={(e) => setEditMethodology(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mandatory Verification Checks (one per line)
                </label>
                <textarea
                  rows={4}
                  disabled={!canEditSkills}
                  value={editChecksText}
                  onChange={(e) => setEditChecksText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  SKILL.md Rulebook &amp; Synthesis Specification
                </label>
                <textarea
                  rows={10}
                  disabled={!canEditSkills}
                  value={editMarkdown}
                  onChange={(e) => setEditMarkdown(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md leading-relaxed"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={!canEditSkills || savingSkill}
                  onClick={() => void handleSaveSkillEdit()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingSkill ? 'Saving...' : 'Save Enhanced Skill Version'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'er_diagram' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
            <Database className="w-4 h-4 text-[#1E3A5F]" />
            <h2 className="text-base font-semibold text-slate-900">
              Entity-Relationship Schema (Arch Point Wellness Firebase Blueprint)
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                name: 'TeamMember & CV',
                path: '/teamMembers/{uid} + /cv/current',
                rel: 'Owner + Admin PII-Isolated Directory',
                fields: ['PK uid', 'displayName, phone, designation', 'role (super_admin|admin|employee|it_processor|counsellor|client)', 'status (pending|active|suspended)', 'subcollection /cv/current'],
              },
              {
                name: 'StaffDirectory (Public Safe)',
                path: '/staffDirectory/{uid}',
                rel: 'Used by Onboarding Desk for Counsellor Assignment',
                fields: ['PK uid', 'displayName', 'role, status, specialty'],
              },
              {
                name: 'Assessment (Client Dossier)',
                path: '/assessments/{assessmentId}',
                rel: 'Client self-submit -> Employee verify -> IT -> Counsellor',
                fields: ['PK id', 'clientCode (APW-EKS-...)', 'clientName, clientEmail, clientPhone', 'birthDate, anniversaryDate, birthTime, birthPlace', 'paymentStatus, onboardingVerified', 'counsellingSession, reportNotes, counsellingNotes'],
              },
              {
                name: 'SkillVerification (M2–M9)',
                path: '.../skills/{skillId}',
                rel: 'N : 1 Assessment (6 skill docs)',
                fields: ['PK skillId', 'status (pending|draft|confirmed)', 'structuredData (map)', 'verifiedNotes', 'confirmedByUid'],
              },
              {
                name: 'LockedReport',
                path: '.../reports/current',
                rel: '1 : 1 Assessment (Immutable Core + Phrasing)',
                fields: ['PK reportId ("current")', 'integrityHash (SHA-256)', 'coreData (rulebook facts)', 'phrasing (deterministic narrative)', 'lockedByUid, status'],
              },
              {
                name: 'SkillDefinition',
                path: '/skillDefinitions/{skillId}',
                rel: 'Upgraded Skill Rulebooks & ZIP Versions',
                fields: ['PK id', 'version, title, methodology', 'mandatoryChecks', 'markdownRulebook', 'updatedByUid'],
              },
            ].map((entity) => (
              <div key={entity.name} className="border border-slate-200 rounded-md p-4 bg-slate-50/60 space-y-2">
                <div className="text-sm font-semibold text-slate-900">{entity.name}</div>
                <div className="text-xs font-mono text-[#1E3A5F]">{entity.path}</div>
                <div className="text-xs text-slate-500">{entity.rel}</div>
                <ul className="pt-2 border-t border-slate-200 space-y-1 text-xs font-mono text-slate-700">
                  {entity.fields.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'sop' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <ClipboardCheck className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="text-base font-semibold text-slate-900">
                Company Workflow SOP (Arch Point Wellness Pvt. Ltd.)
              </h2>
            </div>
            <ol className="list-decimal pl-5 space-y-2.5 text-sm text-slate-700">
              <li>
                <strong>Client Portal Self-Submission</strong>: Client signs in via Google, uploads DOB/TOB/auto-detected POB, Face, Palms, Handwriting, and Voice at once, receives the Team Arch Point Wellness confirmation email, and exits with no internal database access.
              </li>
              <li>
                <strong>Employee Onboarding &amp; Payment Verification</strong>: Employee reviews new client submissions, assigns the official Client ID, verifies payment status, assigns a Counsellor, and forwards the case to IT.
              </li>
              <li>
                <strong>IT Multi-Modal Processing &amp; EKASA Global Report</strong>: IT person runs Face, Palm, Handwriting, Vedic Astrology &amp; Numerology, Voice Acoustics, and Genius Insights Chakra analysis, generates the locked EKASA Global Report, and pushes it to the Counselling Portal.
              </li>
              <li>
                <strong>Counselling &amp; Google Meet Delivery</strong>: Counsellor reviews the finalized report, schedules a live Google Meet session directly from the portal, saves report &amp; counselling notes, marks Counselling Done, and shares the finalized report to the client email with a warm message.
              </li>
            </ol>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Three-Day Execution &amp; Delivery Blueprint
              </h2>
            </div>
            <div className="space-y-4 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Day 1 — Core Structure, Roles &amp; Firebase</div>
                <p className="mt-1">Express + TypeScript architecture, Firebase Firestore rules across 6 company roles, auto-detected Place of Birth geocoder, and SOP alignment.</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Day 2 — Multi-Modal Modules, ZIP Skills &amp; Meet</div>
                <p className="mt-1">M1–M9 batch ingestion, Genius Insights Chakra matrix parser, ZIP skill upgrade studio, deterministic core lock, and Google Calendar/Meet scheduling.</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Day 3 — Delivery, Notifications &amp; Governance</div>
                <p className="mt-1">Birthday &amp; anniversary reminders, Gmail/SMTP warm report delivery, staff CV management, and Super Admin governance.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ListChecks,
  Loader2,
  Network,
  Paperclip,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { ClientAssessment, TeamMember } from '../types/ekasa';
import { ApiClient } from '../services/ApiClient';
import { AssessmentRepository } from '../services/AssessmentRepository';

type SmartToolTab = 'search' | 'docs' | 'decide';

interface SmartToolsViewProps {
  assessments: ClientAssessment[];
  currentUser: TeamMember;
  onOpenAssessment: (assessment: ClientAssessment) => void;
  onViewReport?: (assessment: ClientAssessment) => void;
  onRefreshAssessments: () => Promise<void>;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function pct(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

export function SmartToolsView({
  assessments,
  currentUser,
  onOpenAssessment,
  onViewReport,
  onRefreshAssessments,
}: SmartToolsViewProps) {
  const [activeTab, setActiveTab] = useState<SmartToolTab>('search');

  // --- Tab 1: Smart Search & Match (gemini-embedding-2) ---
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMedia, setSearchMedia] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchDimensions, setSearchDimensions] = useState<number>(0);
  const [searchMatches, setSearchMatches] = useState<
    Array<{
      id: string;
      title: string;
      subtitle?: string;
      similarity: number;
      matchPercent: number;
    }>
  >([]);
  const searchMediaInputRef = useRef<HTMLInputElement | null>(null);

  // --- Tab 2: Analyze Docs & Files (gemini-4-hydrogen) ---
  const [docFile, setDocFile] = useState<{
    name: string;
    mimeType: string;
    sizeKb: number;
    base64: string;
  } | null>(null);
  const [docQuestion, setDocQuestion] = useState('');
  const [analyzingDoc, setAnalyzingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<Awaited<
    ReturnType<typeof ApiClient.analyzeDocument>
  > | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  // --- Tab 3: Sort, Score & Decide (gemini-decision-2) ---
  const [selectedDossierId, setSelectedDossierId] = useState<string>(
    () => assessments[0]?.id || ''
  );
  const [decisionNotes, setDecisionNotes] = useState('');
  const [decisionAttachment, setDecisionAttachment] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [evaluatingDecision, setEvaluatingDecision] = useState(false);
  const [applyingDept, setApplyingDept] = useState(false);
  const [decisionNotice, setDecisionNotice] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<Awaited<
    ReturnType<typeof ApiClient.evaluateIntakeDecision>
  > | null>(null);
  const decisionFileRef = useRef<HTMLInputElement | null>(null);

  const assessmentById = useMemo(() => {
    const map = new Map<string, ClientAssessment>();
    for (const a of assessments) map.set(a.id, a);
    return map;
  }, [assessments]);

  const selectedDossier = assessmentById.get(selectedDossierId) || null;

  const handlePickSearchMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await readFileAsBase64(file);
      setSearchMedia({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        base64,
      });
      setSearchError(null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to read attachment.');
    }
  };

  const handleRunSemanticMatch = async () => {
    setSearchError(null);
    if (!searchQuery.trim() && !searchMedia) {
      setSearchError('Enter a search phrase or attach an image/audio reference to match.');
      return;
    }
    if (assessments.length === 0) {
      setSearchError('No client dossiers are loaded yet. Create or import dossiers first.');
      return;
    }

    setSearching(true);
    try {
      const candidates = assessments.map((a) => ({
        id: a.id,
        title: a.clientName,
        subtitle: `${a.clientCode} · ${a.stage.replace('_', ' ')}${a.department ? ` · ${a.department}` : ''}`,
        text: [
          `Client: ${a.clientName} (${a.clientCode})`,
          `Gender: ${a.gender}, Birth: ${a.birthDate} at ${a.birthTime}, Place: ${a.birthPlace}`,
          `Stage: ${a.stage}, Payment: ${a.paymentStatus || 'pending'}, Delivery: ${a.deliveryStatus || 'not_sent'}`,
          a.department ? `Department: ${a.department}` : '',
          a.tags && a.tags.length > 0 ? `Tags: ${a.tags.join(', ')}` : '',
          a.reportNotes ? `Report Notes: ${a.reportNotes}` : '',
          a.counsellingNotes ? `Counselling Notes: ${a.counsellingNotes}` : '',
          a.actionPlan && a.actionPlan.length > 0
            ? `Action Items: ${a.actionPlan.map((i) => i.title).join('; ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      }));

      const res = await ApiClient.semanticMatch({
        query: searchQuery.trim() || undefined,
        mediaBase64: searchMedia?.base64,
        mediaMimeType: searchMedia?.mimeType,
        candidates,
        topK: 20,
      });
      setSearchMatches(res.matches);
      setSearchDimensions(res.dimensions);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Semantic matching failed.');
    } finally {
      setSearching(false);
    }
  };

  const handlePickDocument = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null);
    setDocResult(null);
    if (file.size > 20 * 1024 * 1024) {
      setDocError('Please choose a file smaller than 20 MB.');
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setDocFile({
        name: file.name,
        mimeType: file.type || '',
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        base64,
      });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to read the selected document.');
    }
  };

  const handleAnalyzeDocument = async () => {
    setDocError(null);
    if (!docFile) {
      setDocError('Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file first.');
      return;
    }
    setAnalyzingDoc(true);
    try {
      const res = await ApiClient.analyzeDocument({
        fileName: docFile.name,
        mimeType: docFile.mimeType || undefined,
        base64Data: docFile.base64,
        question: docQuestion.trim() || undefined,
      });
      setDocResult(res);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzingDoc(false);
    }
  };

  const handlePickDecisionAttachment = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await readFileAsBase64(file);
      setDecisionAttachment({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        base64,
      });
      setDecisionError(null);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Unable to read attachment.');
    }
  };

  const handleEvaluateDecision = async () => {
    setDecisionError(null);
    setDecisionNotice(null);
    if (!selectedDossier && !decisionNotes.trim() && !decisionAttachment) {
      setDecisionError('Select a client dossier or enter intake notes to score and route.');
      return;
    }

    setEvaluatingDecision(true);
    try {
      const dossierPayload = selectedDossier
        ? {
            clientCode: selectedDossier.clientCode,
            clientName: selectedDossier.clientName,
            hasEmail: Boolean(selectedDossier.clientEmail),
            hasPhone: Boolean(selectedDossier.clientPhone),
            gender: selectedDossier.gender,
            birthDate: selectedDossier.birthDate,
            birthTime: selectedDossier.birthTime,
            birthPlace: selectedDossier.birthPlace,
            stage: selectedDossier.stage,
            paymentStatus: selectedDossier.paymentStatus || 'pending',
            onboardingVerified: Boolean(selectedDossier.onboardingVerified),
            deliveryStatus: selectedDossier.deliveryStatus || 'not_sent',
            skillsConfirmedCount: selectedDossier.skillsConfirmedCount,
            department: selectedDossier.department || '',
            tags: selectedDossier.tags || [],
            reportNotes: selectedDossier.reportNotes || '',
            counsellingNotes: selectedDossier.counsellingNotes || '',
          }
        : undefined;

      const res = await ApiClient.evaluateIntakeDecision({
        dossier: dossierPayload,
        notes: decisionNotes.trim() || undefined,
        attachmentBase64: decisionAttachment?.base64,
        attachmentMimeType: decisionAttachment?.mimeType,
      });
      setDecisionResult(res);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Calibrated triage failed.');
    } finally {
      setEvaluatingDecision(false);
    }
  };

  const handleApplyDepartment = async () => {
    if (!selectedDossier || !decisionResult) return;
    setApplyingDept(true);
    setDecisionError(null);
    setDecisionNotice(null);
    try {
      const deptLabel = decisionResult.recommendedDepartment.label;
      await AssessmentRepository.updateAssessmentMeta(
        selectedDossier.id,
        { department: deptLabel },
        currentUser,
        `Applied recommended department "${deptLabel}" from intake scoring`
      );
      await onRefreshAssessments();
      setDecisionNotice(`Saved department "${deptLabel}" on ${selectedDossier.clientName}.`);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Failed to update department.');
    } finally {
      setApplyingDept(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#1E3A5F]">
            Search, Docs &amp; Triage
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Semantic dossier matching, document extraction (PDF, Word, Excel, PowerPoint), and calibrated intake scoring.
          </p>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-md border border-slate-200 self-start">
          {[
            { id: 'search' as const, label: 'Smart Search', icon: Network },
            { id: 'docs' as const, label: 'Analyze Docs', icon: FileSpreadsheet },
            { id: 'decide' as const, label: 'Sort & Score', icon: ListChecks },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#1E3A5F] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SMART SEARCH & MATCH */}
      {activeTab === 'search' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Semantic &amp; Multimodal Dossier Search
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Match across {assessments.length} client dossiers using meaning-based embeddings and cosine similarity. Attach an optional image or audio clip to find related cases.
                </p>
              </div>
              {searchDimensions > 0 && (
                <span className="text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 px-2 py-1 rounded">
                  {searchDimensions}-dim vectors
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRunSemanticMatch();
                  }}
                  placeholder="e.g., leadership coaching clients born in Mumbai with pending counselling..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <input
                ref={searchMediaInputRef}
                type="file"
                accept="image/*,audio/*"
                className="hidden"
                onChange={(e) => void handlePickSearchMedia(e)}
              />
              <button
                type="button"
                onClick={() => searchMediaInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach Image / Audio</span>
              </button>

              <button
                type="button"
                disabled={searching}
                onClick={() => void handleRunSemanticMatch()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
              >
                {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{searching ? 'Matching...' : 'Rank Matches'}</span>
              </button>
            </div>

            {searchMedia && (
              <div className="inline-flex items-center gap-2 text-xs bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-md text-slate-700">
                <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                <span className="truncate max-w-xs">{searchMedia.name}</span>
                <button
                  type="button"
                  onClick={() => setSearchMedia(null)}
                  className="text-slate-400 hover:text-slate-700"
                  aria-label="Remove attachment"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {searchError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                {searchError}
              </div>
            )}
          </div>

          {searchMatches.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Ranked Dossier Matches ({searchMatches.length})
                </span>
                <span className="text-[11px] text-slate-500">Sorted by cosine similarity</span>
              </div>
              <div className="divide-y divide-slate-100">
                {searchMatches.map((m, idx) => {
                  const item = assessmentById.get(m.id);
                  return (
                    <div
                      key={m.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 flex items-start gap-3">
                        <span className="text-xs font-mono text-slate-400 w-6 pt-0.5 tabular-nums">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {m.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {m.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="w-32">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="text-slate-600">cos {m.similarity.toFixed(3)}</span>
                            <span className="font-semibold text-[#1E3A5F]">{m.matchPercent}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#1E3A5F] rounded-full"
                              style={{ width: `${m.matchPercent}%` }}
                            />
                          </div>
                        </div>

                        {item && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenAssessment(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </button>
                            {onViewReport && (
                              <button
                                type="button"
                                onClick={() => onViewReport(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded hover:bg-[#162C49]"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Report</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANALYZE DOCS & FILES */}
      {activeTab === 'docs' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Document &amp; File Analyzer
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, or TXT files up to 20 MB to summarize key points, extract structured data, and answer questions grounded in the file.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5">
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt"
                  className="hidden"
                  onChange={(e) => void handlePickDocument(e)}
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="w-full border border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-[#1E3A5F] hover:bg-slate-50/60 transition-colors"
                >
                  <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-800 mt-2">
                    {docFile ? docFile.name : 'Choose PDF, Word, Excel, or PowerPoint file'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {docFile
                      ? `${docFile.sizeKb} KB ready to analyze`
                      : 'Supports .pdf, .docx, .xlsx, .pptx, .csv, .txt'}
                  </div>
                </button>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Optional question grounded in this document
                </label>
                <textarea
                  value={docQuestion}
                  onChange={(e) => setDocQuestion(e.target.value)}
                  rows={3}
                  placeholder="e.g., What are the client's birth details, stated goals, or key financial metrics?"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
                <div className="flex items-center justify-end gap-2">
                  {docFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setDocFile(null);
                        setDocResult(null);
                        setDocError(null);
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={analyzingDoc || !docFile}
                    onClick={() => void handleAnalyzeDocument()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                  >
                    {analyzingDoc ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    <span>{analyzingDoc ? 'Analyzing File...' : 'Analyze Document'}</span>
                  </button>
                </div>
              </div>
            </div>

            {docError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                {docError}
              </div>
            )}
          </div>

          {docResult && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Executive Summary
                    </h3>
                    <span className="text-[11px] font-medium px-2 py-0.5 bg-slate-100 text-slate-700 rounded border border-slate-200">
                      {docResult.documentType}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {docResult.summary}
                  </p>
                </div>

                {docResult.answer && (
                  <div className="bg-teal-50/60 border border-teal-200 rounded-lg p-5 space-y-1.5">
                    <div className="text-xs font-semibold text-teal-900">
                      Answer to Your Question
                    </div>
                    <p className="text-sm text-teal-950 leading-relaxed">
                      {docResult.answer}
                    </p>
                  </div>
                )}

                {docResult.keyPoints.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">Key Points</h3>
                    <ul className="space-y-2">
                      {docResult.keyPoints.map((pt, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Extracted Onboarding Fields
                  </h3>
                  <div className="grid grid-cols-1 gap-2 text-xs">
                    {Object.entries(docResult.extractedFields).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-b-0"
                      >
                        <span className="text-slate-500 capitalize">
                          {k.replace(/([A-Z])/g, ' $1')}
                        </span>
                        <span className="text-slate-900 font-medium text-right break-words max-w-[60%]">
                          {v || '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {docResult.structuredRows.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      Structured Facts &amp; Metrics
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-100">
                        {docResult.structuredRows.map((row, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2 text-slate-500 align-top w-2/5">
                              {row.label}
                            </td>
                            <td className="px-4 py-2 text-slate-900 font-medium">
                              {row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SORT, SCORE & DECIDE */}
      {activeTab === 'decide' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Calibrated Intake Scoring &amp; Routing
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Evaluate client dossiers with calibrated yes/no probabilities, department &amp; workflow routing choices, and ordered readiness/complexity rubrics.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Client Dossier
                  </label>
                  <select
                    value={selectedDossierId}
                    onChange={(e) => {
                      setSelectedDossierId(e.target.value);
                      setDecisionResult(null);
                      setDecisionNotice(null);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                  >
                    <option value="">Custom notes only (no dossier)</option>
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.clientName} ({a.clientCode}) — {a.stage.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <input
                    ref={decisionFileRef}
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => void handlePickDecisionAttachment(e)}
                  />
                  <button
                    type="button"
                    onClick={() => decisionFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>
                      {decisionAttachment
                        ? decisionAttachment.name
                        : 'Optional image or PDF scan'}
                    </span>
                  </button>
                  {decisionAttachment && (
                    <button
                      type="button"
                      onClick={() => setDecisionAttachment(null)}
                      className="ml-2 text-xs text-slate-500 hover:text-slate-800"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Additional context or intake notes
                </label>
                <textarea
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                  rows={3}
                  placeholder="Optional: paste client message, urgency cues, payment confirmation notes, or review questions..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={evaluatingDecision}
                    onClick={() => void handleEvaluateDecision()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                  >
                    {evaluatingDecision ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ClipboardCheck className="w-3.5 h-3.5" />
                    )}
                    <span>{evaluatingDecision ? 'Evaluating...' : 'Run Calibrated Check'}</span>
                  </button>
                </div>
              </div>
            </div>

            {decisionError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                {decisionError}
              </div>
            )}
            {decisionNotice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
                {decisionNotice}
              </div>
            )}
          </div>

          {decisionResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Yes / No Gates */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Calibrated Yes / No Gates
                </h3>
                {[
                  {
                    label: 'Intake Complete & Coherent',
                    data: decisionResult.intakeComplete,
                    goodWhenTrue: true,
                  },
                  {
                    label: 'Priority Follow-up Needed',
                    data: decisionResult.priorityFollowup,
                    goodWhenTrue: false,
                  },
                ].map((gate) => (
                  <div key={gate.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{gate.label}</span>
                      <span
                        className={`font-semibold px-2 py-0.5 rounded border ${
                          gate.data.verdict
                            ? gate.goodWhenTrue
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {gate.data.verdict ? 'Yes' : 'No'} · {pct(gate.data.probability)}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          gate.data.verdict && !gate.goodWhenTrue
                            ? 'bg-amber-500'
                            : 'bg-[#1E3A5F]'
                        }`}
                        style={{ width: pct(gate.data.probability) }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Confidence: {pct(gate.data.confidence)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Rubric Scores */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Ordered Rubric Scores
                </h3>
                {[
                  { label: 'Dossier Readiness', data: decisionResult.readinessScore },
                  { label: 'Advisory Complexity', data: decisionResult.complexityScore },
                ].map((item) => (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{item.label}</span>
                      <span className="font-mono font-semibold text-[#1E3A5F] tabular-nums">
                        {item.data.score.toFixed(2)} / {item.data.maxScore} ({item.data.normalizedPct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full"
                        style={{ width: `${item.data.normalizedPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-600 leading-snug">
                      {item.data.topLevelLabel}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recommended Department */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Recommended Department
                    </h3>
                    <div className="text-base font-bold text-[#1E3A5F] mt-0.5">
                      {decisionResult.recommendedDepartment.label}
                    </div>
                  </div>
                  {selectedDossier && (
                    <button
                      type="button"
                      disabled={applyingDept}
                      onClick={() => void handleApplyDepartment()}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
                    >
                      {applyingDept ? 'Saving...' : 'Apply to Dossier'}
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  {Object.entries(decisionResult.recommendedDepartment.probabilities)
                    .sort(([, a], [, b]) => b - a)
                    .map(([k, prob]) => (
                      <div key={k} className="space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-600 capitalize">
                            {k.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono tabular-nums text-slate-800">
                            {pct(prob)}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1E3A5F] rounded-full"
                            style={{ width: pct(prob) }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Workflow Route */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Suggested Workflow Route
                  </h3>
                  <div className="text-base font-bold text-[#1E3A5F] mt-0.5">
                    {decisionResult.routingStage.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Confidence: {pct(decisionResult.routingStage.confidence)}
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  {Object.entries(decisionResult.routingStage.probabilities)
                    .sort(([, a], [, b]) => b - a)
                    .map(([k, prob]) => (
                      <div key={k} className="space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-600 capitalize">
                            {k.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono tabular-nums text-slate-800">
                            {pct(prob)}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 rounded-full"
                            style={{ width: pct(prob) }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Link as LinkIcon,
  Lock,
  RefreshCw,
  Search,
  FileText,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ClientAssessment, LockedReportDocument, TeamMember } from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';
import { getCachedWorkspaceAccessToken } from '../services/firebase';
import { ApiClient } from '../services/ApiClient';
import {
  GoogleSheetsSyncService,
  SHEET_FIELD_LABELS,
  autoDetectColumnMapping,
  exportAssessmentsToCsv,
  extractSpreadsheetId,
  findDuplicateAssessment,
  isRowAlreadyInCRM,
  parseLocalCsvText,
  parseRowsWithMapping,
  type ModalityExtractionState,
  type ParsedSheetClientRow,
  type RowExtractionSummary,
  type SheetColumnMapping,
  type SpreadsheetListItem,
} from '../services/GoogleSheetsSyncService';

interface GoogleSheetSyncCardProps {
  currentUser: TeamMember;
  assessments: ClientAssessment[];
  onRefreshAssessments: () => Promise<void>;
}

type SyncMode = 'public' | 'oauth' | 'csv';

interface PublicTabOption {
  name: string;
  gid: string;
}

interface SavedSheetEntry {
  urlOrId: string;
  title: string;
  gid?: string;
  tabName?: string;
  mode: 'public' | 'oauth';
}

interface SavedSheetConfig {
  mode: SyncMode;
  spreadsheetUrlOrId: string;
  defaultSheetUrl?: string;
  tabName?: string;
  gid?: string;
  autoSync?: boolean;
  autoOnboard?: boolean;
  autoGenerateReports?: boolean;
  phrasingMode?: 'ai_hybrid' | 'deterministic';
  mapping?: SheetColumnMapping;
  recentSheets?: SavedSheetEntry[];
}

const STORAGE_CONFIG_KEY = 'ekasa_google_sheet_sync_config_v2';
const STORAGE_ROW_EXTRACTION_KEY = 'ekasa_sheet_row_extraction_status_v1';

function loadRowExtractionMap(): Record<string, RowExtractionSummary> {
  try {
    const raw = window.localStorage.getItem(STORAGE_ROW_EXTRACTION_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RowExtractionSummary>) : {};
  } catch {
    return {};
  }
}

function saveRowExtractionMap(map: Record<string, RowExtractionSummary>) {
  try {
    window.localStorage.setItem(STORAGE_ROW_EXTRACTION_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedConfig(): SavedSheetConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_CONFIG_KEY);
    if (raw) {
      return JSON.parse(raw) as SavedSheetConfig;
    }
    const legacyRaw = window.localStorage.getItem('ekasa_google_sheet_sync_config');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        spreadsheetId?: string;
        tabName?: string;
        autoSync?: boolean;
        autoOnboard?: boolean;
        mapping?: SheetColumnMapping;
      };
      return {
        mode: 'public',
        spreadsheetUrlOrId: legacy.spreadsheetId || '',
        tabName: legacy.tabName,
        autoSync: legacy.autoSync,
        autoOnboard: legacy.autoOnboard,
        mapping: legacy.mapping,
        recentSheets: [],
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { mode: 'public', spreadsheetUrlOrId: '', recentSheets: [] };
}

export function GoogleSheetSyncCard({
  currentUser,
  assessments,
  onRefreshAssessments,
}: GoogleSheetSyncCardProps) {
  const initialCfg = useMemo(() => loadSavedConfig(), []);
  const [mode, setMode] = useState<SyncMode>(initialCfg.mode || 'public');
  const [sheetUrlInput, setSheetUrlInput] = useState(initialCfg.spreadsheetUrlOrId || '');
  const [activeTarget, setActiveTarget] = useState(initialCfg.spreadsheetUrlOrId || '');
  const [sheetTitle, setSheetTitle] = useState('');
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);

  const [publicTabs, setPublicTabs] = useState<PublicTabOption[]>([]);
  const [selectedGid, setSelectedGid] = useState(initialCfg.gid || '');
  const [oauthTabs, setOauthTabs] = useState<string[]>([]);
  const [selectedTab, setSelectedTab] = useState(initialCfg.tabName || '');

  const [spreadsheetsList, setSpreadsheetsList] = useState<SpreadsheetListItem[]>([]);
  const [recentSheets, setRecentSheets] = useState<SavedSheetEntry[]>(initialCfg.recentSheets || []);

  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<SheetColumnMapping>(initialCfg.mapping || {});
  const [showMappingEditor, setShowMappingEditor] = useState(false);

  const [autoSync, setAutoSync] = useState(Boolean(initialCfg.autoSync));
  const [autoOnboard, setAutoOnboard] = useState(
    initialCfg.autoOnboard !== undefined ? Boolean(initialCfg.autoOnboard) : true
  );
  const [autoGenerateReports, setAutoGenerateReports] = useState(
    Boolean(initialCfg.autoGenerateReports)
  );
  const [phrasingMode, setPhrasingMode] = useState<'ai_hybrid' | 'deterministic'>(
    initialCfg.phrasingMode || 'ai_hybrid'
  );
  const [defaultSheetUrl, setDefaultSheetUrl] = useState(initialCfg.defaultSheetUrl || '');
  const [rowExtractionMap, setRowExtractionMap] = useState<Record<string, RowExtractionSummary>>(
    () => loadRowExtractionMap()
  );
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportingSummary, setExportingSummary] = useState(false);

  const [rowFilter, setRowFilter] = useState<'all' | 'new' | 'synced'>('all');
  const [rowSearch, setRowSearch] = useState('');

  const [csvPasteText, setCsvPasteText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isAuthorized, setIsAuthorized] = useState(() => Boolean(getCachedWorkspaceAccessToken()));
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [importingRowNum, setImportingRowNum] = useState<number | null>(null);
  const [batchSyncing, setBatchSyncing] = useState(false);
  const [progressNote, setProgressNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recordRowExtraction = useCallback((rowKey: string, summary: RowExtractionSummary) => {
    setRowExtractionMap((prev) => {
      const next = { ...prev, [rowKey]: summary };
      saveRowExtractionMap(next);
      return next;
    });
  }, []);

  const persistConfig = useCallback(
    (patch: Partial<SavedSheetConfig>) => {
      const next: SavedSheetConfig = {
        mode: patch.mode ?? mode,
        spreadsheetUrlOrId: patch.spreadsheetUrlOrId ?? activeTarget,
        defaultSheetUrl: patch.defaultSheetUrl ?? defaultSheetUrl,
        tabName: patch.tabName ?? selectedTab,
        gid: patch.gid ?? selectedGid,
        autoSync: patch.autoSync ?? autoSync,
        autoOnboard: patch.autoOnboard ?? autoOnboard,
        autoGenerateReports: patch.autoGenerateReports ?? autoGenerateReports,
        phrasingMode: patch.phrasingMode ?? phrasingMode,
        mapping: patch.mapping ?? columnMapping,
        recentSheets: patch.recentSheets ?? recentSheets,
      };
      try {
        window.localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [
      mode,
      activeTarget,
      defaultSheetUrl,
      selectedTab,
      selectedGid,
      autoSync,
      autoOnboard,
      autoGenerateReports,
      phrasingMode,
      columnMapping,
      recentSheets,
    ]
  );

  const recordRecentSheet = useCallback(
    (entry: SavedSheetEntry) => {
      setRecentSheets((prev) => {
        const deduped = [
          entry,
          ...prev.filter((item) => item.urlOrId !== entry.urlOrId),
        ].slice(0, 5);
        persistConfig({ recentSheets: deduped });
        return deduped;
      });
    },
    [persistConfig]
  );

  const parsedRows = useMemo(() => {
    if (headers.length === 0) return [];
    return parseRowsWithMapping(rawRows, columnMapping);
  }, [headers.length, rawRows, columnMapping]);

  const enrichedRows = useMemo(() => {
    return parsedRows.map((row) => ({
      row,
      alreadyInCrm: isRowAlreadyInCRM(row, assessments),
    }));
  }, [parsedRows, assessments]);

  const newRows = useMemo(
    () => enrichedRows.filter((item) => !item.alreadyInCrm).map((item) => item.row),
    [enrichedRows]
  );

  const syncedCount = parsedRows.length - newRows.length;

  const visibleRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return enrichedRows.filter(({ row, alreadyInCrm }) => {
      if (rowFilter === 'new' && alreadyInCrm) return false;
      if (rowFilter === 'synced' && !alreadyInCrm) return false;
      if (!q) return true;
      return (
        row.clientName.toLowerCase().includes(q) ||
        row.clientEmail.toLowerCase().includes(q) ||
        row.clientPhone.toLowerCase().includes(q) ||
        row.birthPlace.toLowerCase().includes(q)
      );
    });
  }, [enrichedRows, rowFilter, rowSearch]);

  const applyLoadedMatrix = useCallback(
    (
      loadedHeaders: string[],
      loadedRows: string[][],
      targetKey: string,
      tabName: string,
      gid: string,
      targetMode: SyncMode
    ) => {
      setHeaders(loadedHeaders);
      setRawRows(loadedRows);
      const detected = autoDetectColumnMapping(loadedHeaders);
      const saved = loadSavedConfig();
      const shouldReuseMapping =
        saved.spreadsheetUrlOrId === targetKey &&
        saved.mapping &&
        Object.keys(saved.mapping).length > 0;
      const resolvedMapping = shouldReuseMapping ? saved.mapping! : detected;
      setColumnMapping(resolvedMapping);
      setLastFetchedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      persistConfig({
        mode: targetMode,
        spreadsheetUrlOrId: targetKey,
        tabName,
        gid,
        mapping: resolvedMapping,
      });
    },
    [persistConfig]
  );

  const fetchPublicSpreadsheet = useCallback(
    async (urlOrId: string, opts?: { gid?: string; sheetName?: string }) => {
      const cleaned = urlOrId.trim();
      if (!cleaned) {
        setError(
          'Paste a public Google Sheets link (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
        );
        return;
      }
      setError(null);
      setProgressNote(null);
      setLoadingSheet(true);
      try {
        const res = await ApiClient.fetchPublicSheet({
          urlOrId: cleaned,
          gid: opts?.gid,
          sheetName: opts?.sheetName,
        });
        setSheetTitle(res.title);
        setPublicTabs(res.tabs);
        setSelectedGid(res.gid);
        setSelectedTab(res.activeTab);
        setActiveTarget(cleaned);
        setSheetUrlInput(cleaned);
        applyLoadedMatrix(res.headers, res.rows, cleaned, res.activeTab, res.gid, 'public');
        recordRecentSheet({
          urlOrId: cleaned,
          title: res.title,
          gid: res.gid,
          tabName: res.activeTab,
          mode: 'public',
        });
        setProgressNote(
          `Loaded ${res.rowCount} row(s) from "${res.title}" (${res.activeTab}) via public link.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch public Google Sheet.');
      } finally {
        setLoadingSheet(false);
      }
    },
    [applyLoadedMatrix, recordRecentSheet]
  );

  const fetchOAuthSpreadsheet = useCallback(
    async (spreadsheetId: string, preferredTab?: string, forceReauth = false) => {
      setError(null);
      setProgressNote(null);
      setLoadingSheet(true);
      try {
        const token = await GoogleSheetsSyncService.ensureSheetsToken(forceReauth);
        setIsAuthorized(true);

        const meta = await GoogleSheetsSyncService.getSpreadsheetMetadata(spreadsheetId, token);
        setSheetTitle(meta.title);
        setOauthTabs(meta.tabs);
        const tabToRead =
          preferredTab && meta.tabs.includes(preferredTab) ? preferredTab : meta.tabs[0];
        setSelectedTab(tabToRead);
        setActiveTarget(spreadsheetId);
        setSheetUrlInput(spreadsheetId);

        const data = await GoogleSheetsSyncService.fetchSheetValues(spreadsheetId, tabToRead, token);
        applyLoadedMatrix(data.headers, data.rows, spreadsheetId, tabToRead, '', 'oauth');
        recordRecentSheet({
          urlOrId: spreadsheetId,
          title: meta.title,
          tabName: tabToRead,
          mode: 'oauth',
        });
        setProgressNote(
          `Loaded ${data.rows.length} row(s) from "${meta.title}" (${tabToRead}) via Google Drive.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load Google Sheet.';
        if (msg === 'REAUTH_REQUIRED') {
          setIsAuthorized(false);
          setError(
            'Google Sheets & Drive permission is needed for private sheets. Switch to Public Link mode for open sheets, or click Connect Google Drive.'
          );
        } else {
          setError(msg);
        }
      } finally {
        setLoadingSheet(false);
      }
    },
    [applyLoadedMatrix, recordRecentSheet]
  );

  const handleAuthorizeAndListSheets = async () => {
    setError(null);
    setLoadingSheet(true);
    try {
      const token = await GoogleSheetsSyncService.ensureSheetsToken(true);
      setIsAuthorized(true);
      const list = await GoogleSheetsSyncService.listSpreadsheets(token);
      setSpreadsheetsList(list);
      const id = extractSpreadsheetId(activeTarget);
      if (id) {
        await fetchOAuthSpreadsheet(id, selectedTab, false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Workspace connection failed.';
      if (msg === 'REAUTH_REQUIRED') {
        setError('Google Sheets/Drive access was denied. You can still use Public Link mode with no extra sign-in.');
      } else {
        setError(msg);
      }
    } finally {
      setLoadingSheet(false);
    }
  };

  // Auto-load saved public sheet on first mount if user already linked one
  const didBootRef = useRef(false);
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;

    const bootTarget = initialCfg.defaultSheetUrl || initialCfg.spreadsheetUrlOrId;
    if (initialCfg.mode === 'public' && bootTarget) {
      void fetchPublicSpreadsheet(bootTarget, {
        gid: initialCfg.gid,
        sheetName: initialCfg.tabName,
      });
    } else if (initialCfg.mode === 'oauth') {
      const token = getCachedWorkspaceAccessToken();
      if (!token) return;
      setIsAuthorized(true);
      GoogleSheetsSyncService.listSpreadsheets(token)
        .then((list) => {
          setSpreadsheetsList(list);
          const id = extractSpreadsheetId(initialCfg.spreadsheetUrlOrId);
          if (id) {
            void fetchOAuthSpreadsheet(id, initialCfg.tabName, false);
          }
        })
        .catch(() => {
          // Wait for explicit reconnect
        });
    }
  }, [fetchOAuthSpreadsheet, fetchPublicSpreadsheet, initialCfg]);

  const handleLoadFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'public') {
      await fetchPublicSpreadsheet(sheetUrlInput);
      return;
    }
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setError('Paste a valid Google Sheets URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.');
      return;
    }
    await fetchOAuthSpreadsheet(id, undefined, false);
  };

  const handlePublicTabChange = async (gid: string) => {
    const tab = publicTabs.find((t) => t.gid === gid);
    setSelectedGid(gid);
    if (tab) setSelectedTab(tab.name);
    if (activeTarget) {
      await fetchPublicSpreadsheet(activeTarget, { gid, sheetName: tab?.name });
    }
  };

  const handleOAuthTabChange = async (tabName: string) => {
    setSelectedTab(tabName);
    persistConfig({ tabName });
    const id = extractSpreadsheetId(activeTarget);
    if (id) {
      await fetchOAuthSpreadsheet(id, tabName, false);
    }
  };

  const handleCsvFileUpload = async (file: File) => {
    setError(null);
    setProgressNote(null);
    try {
      const text = await file.text();
      const parsed = parseLocalCsvText(text);
      if (parsed.headers.length === 0) {
        setError('CSV file appears empty.');
        return;
      }
      setSheetTitle(file.name);
      setActiveTarget(file.name);
      setPublicTabs([]);
      setOauthTabs([]);
      applyLoadedMatrix(parsed.headers, parsed.rows, file.name, file.name, '', 'csv');
      setProgressNote(`Parsed ${parsed.rows.length} row(s) from "${file.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read CSV file.');
    }
  };

  const handleParsePastedCsv = () => {
    setError(null);
    setProgressNote(null);
    const parsed = parseLocalCsvText(csvPasteText);
    if (parsed.headers.length === 0) {
      setError('Paste CSV text with a header row first.');
      return;
    }
    setSheetTitle('Pasted CSV Data');
    setActiveTarget('pasted-csv');
    setPublicTabs([]);
    setOauthTabs([]);
    applyLoadedMatrix(parsed.headers, parsed.rows, 'pasted-csv', 'CSV', '', 'csv');
    setProgressNote(`Parsed ${parsed.rows.length} row(s) from pasted CSV.`);
  };

  const handleExportCurrentCrmCsv = async () => {
    setExportingSummary(true);
    setError(null);
    try {
      const reportsById: Record<string, LockedReportDocument | null> = {};
      await Promise.all(
        assessments.map(async (a) => {
          try {
            reportsById[a.id] = await AssessmentRepository.getLockedReport(a.id);
          } catch {
            reportsById[a.id] = null;
          }
        })
      );
      const csv = exportAssessmentsToCsv(assessments, reportsById);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ekasa-summary-scores-birds-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setProgressNote(
        `Exported summary CSV for ${assessments.length} client(s) including Bird profiles & IACES scores.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export summary CSV.');
    } finally {
      setExportingSummary(false);
    }
  };

  const handleSaveAsDefault = () => {
    const target = sheetUrlInput.trim() || activeTarget.trim();
    if (!target) {
      setError('Enter or load a Google Sheet URL first to save it as default.');
      return;
    }
    setDefaultSheetUrl(target);
    persistConfig({ defaultSheetUrl: target, spreadsheetUrlOrId: target });
    setProgressNote('Saved as your default sheet — it will auto-load whenever you open EKASA.');
  };

  const handleRefetch = async () => {
    if (!activeTarget) return;
    if (mode === 'public') {
      await fetchPublicSpreadsheet(activeTarget, { gid: selectedGid, sheetName: selectedTab });
    } else if (mode === 'oauth') {
      const id = extractSpreadsheetId(activeTarget);
      if (id) await fetchOAuthSpreadsheet(id, selectedTab, false);
    }
  };

  const handleClearSheet = () => {
    setHeaders([]);
    setRawRows([]);
    setSheetTitle('');
    setActiveTarget('');
    setSheetUrlInput('');
    setPublicTabs([]);
    setOauthTabs([]);
    setLastFetchedAt(null);
    setProgressNote(null);
    setError(null);
    setAutoSync(false);
    persistConfig({ spreadsheetUrlOrId: '', tabName: '', gid: '', autoSync: false });
  };

  const getTokenForImport = async (): Promise<string | null> => {
    if (mode === 'oauth') {
      return await GoogleSheetsSyncService.ensureSheetsToken(false);
    }
    return getCachedWorkspaceAccessToken();
  };

  const handleImportSingleRow = async (row: ParsedSheetClientRow, generateReport = false) => {
    setError(null);
    setProgressNote(null);
    setImportingRowNum(row.rowNumber);
    try {
      const token = await getTokenForImport();
      const res = await GoogleSheetsSyncService.importClientRowIntoCRM(row, currentUser, token, {
        autoOnboard: autoOnboard || generateReport,
        generateReport,
        phrasingMode,
        onProgress: (msg) => setProgressNote(msg),
      });
      recordRowExtraction(row.rowKey, res.extractionSummary);
      await onRefreshAssessments();
      setProgressNote(
        generateReport && res.extractionSummary.birdCombination
          ? `Generated report for "${res.clientName}" — ${res.extractionSummary.birdCombination} (${res.mediaCount} file(s)).`
          : `Imported "${res.clientName}" with ${res.mediaCount} attached image/scan file(s) into CRM.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to import row ${row.rowNumber}.`);
    } finally {
      setImportingRowNum(null);
    }
  };

  const handleSyncAllNew = useCallback(
    async (generateReportsForBatch = false) => {
      if (newRows.length === 0 || batchSyncing) return;
      setError(null);
      setBatchSyncing(true);
      setBatchProgress({ done: 0, total: newRows.length });
      let importedCount = 0;
      const failedNames: string[] = [];
      try {
        const token =
          mode === 'oauth'
            ? await GoogleSheetsSyncService.ensureSheetsToken(false)
            : getCachedWorkspaceAccessToken();
        for (const row of newRows) {
          setImportingRowNum(row.rowNumber);
          try {
            const res = await GoogleSheetsSyncService.importClientRowIntoCRM(
              row,
              currentUser,
              token,
              {
                autoOnboard: autoOnboard || generateReportsForBatch,
                generateReport: generateReportsForBatch,
                phrasingMode,
                onProgress: (msg) =>
                  setProgressNote(`(${importedCount + failedNames.length + 1}/${newRows.length}) ${msg}`),
              }
            );
            recordRowExtraction(row.rowKey, res.extractionSummary);
            importedCount += 1;
          } catch (rowErr) {
            failedNames.push(
              `${row.clientName} (${rowErr instanceof Error ? rowErr.message : 'failed'})`
            );
          }
          setBatchProgress({ done: importedCount + failedNames.length, total: newRows.length });
        }
        await onRefreshAssessments();
        const suffix =
          failedNames.length > 0 ? ` · ${failedNames.length} failed: ${failedNames.join('; ')}` : '';
        setProgressNote(
          generateReportsForBatch
            ? `Imported & generated ${importedCount}/${newRows.length} report(s) from "${sheetTitle || activeTarget}"${suffix}.`
            : `Synced ${importedCount}/${newRows.length} new client(s) from "${sheetTitle || activeTarget}"${suffix}.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Batch Google Sheet sync encountered an error.');
      } finally {
        setImportingRowNum(null);
        setBatchSyncing(false);
        setBatchProgress(null);
      }
    },
    [
      newRows,
      batchSyncing,
      mode,
      currentUser,
      autoOnboard,
      phrasingMode,
      recordRowExtraction,
      onRefreshAssessments,
      sheetTitle,
      activeTarget,
    ]
  );

  // Auto-Fetch timer (every 60s when enabled & sheet connected — works for public sheets with NO OAuth!)
  const autoSyncBusyRef = useRef(false);
  useEffect(() => {
    if (!autoSync || !activeTarget || mode === 'csv') return;

    const timer = window.setInterval(async () => {
      if (autoSyncBusyRef.current || batchSyncing || loadingSheet) return;
      autoSyncBusyRef.current = true;
      try {
        let fetchedHeaders: string[] = [];
        let fetchedRows: string[][] = [];
        const token = getCachedWorkspaceAccessToken();

        if (mode === 'public') {
          const res = await ApiClient.fetchPublicSheet({
            urlOrId: activeTarget,
            gid: selectedGid,
            sheetName: selectedTab,
          });
          fetchedHeaders = res.headers;
          fetchedRows = res.rows;
        } else if (mode === 'oauth') {
          if (!token) return;
          const id = extractSpreadsheetId(activeTarget);
          if (!id) return;
          const latest = await GoogleSheetsSyncService.fetchSheetValues(id, selectedTab, token);
          fetchedHeaders = latest.headers;
          fetchedRows = latest.rows;
        }

        setHeaders(fetchedHeaders);
        setRawRows(fetchedRows);
        setLastFetchedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        const latestParsed = parseRowsWithMapping(fetchedRows, columnMapping);
        const latestNew = latestParsed.filter((r) => !isRowAlreadyInCRM(r, assessments));
        if (latestNew.length > 0) {
          let count = 0;
          for (const row of latestNew) {
            setImportingRowNum(row.rowNumber);
            const res = await GoogleSheetsSyncService.importClientRowIntoCRM(row, currentUser, token, {
              autoOnboard: autoOnboard || autoGenerateReports,
              generateReport: autoGenerateReports,
              phrasingMode,
              onProgress: (msg) =>
                setProgressNote(`Auto-Sync (${count + 1}/${latestNew.length}): ${msg}`),
            });
            recordRowExtraction(row.rowKey, res.extractionSummary);
            count += 1;
          }
          await onRefreshAssessments();
          setProgressNote(
            autoGenerateReports
              ? `Auto-synced & generated ${count} new report(s) from Google Sheet.`
              : `Auto-synced ${count} new client row(s) from Google Sheet.`
          );
        }
      } catch {
        // Retry silently on the next polling cycle
      } finally {
        setImportingRowNum(null);
        autoSyncBusyRef.current = false;
      }
    }, 60000);

    return () => window.clearInterval(timer);
  }, [
    autoSync,
    activeTarget,
    mode,
    selectedGid,
    selectedTab,
    batchSyncing,
    loadingSheet,
    columnMapping,
    assessments,
    currentUser,
    autoOnboard,
    autoGenerateReports,
    phrasingMode,
    recordRowExtraction,
    onRefreshAssessments,
  ]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Google Sheets Sync &amp; CSV Hub
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Connect any public Google Sheet directly with zero extra sign-in, browse private Drive sheets, or upload CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('public');
                setError(null);
                persistConfig({ mode: 'public' });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'public'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-emerald-700" />
              <span>Public Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('oauth');
                setError(null);
                persistConfig({ mode: 'oauth' });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'oauth'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#1E3A5F]" />
              <span>Private Drive</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('csv');
                setError(null);
                persistConfig({ mode: 'csv' });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'csv'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
              <span>CSV Upload</span>
            </button>
          </div>

          <button
            type="button"
            disabled={assessments.length === 0 || exportingSummary}
            onClick={() => void handleExportCurrentCrmCsv()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingSummary ? 'Exporting...' : 'Export Summary CSV'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {progressNote && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{progressNote}</span>
        </div>
      )}

      {/* Public Link or Private Drive Input */}
      {mode !== 'csv' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            {mode === 'oauth' && spreadsheetsList.length > 0 && (
              <div className="lg:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Sheet from Google Drive
                </label>
                <select
                  value={extractSpreadsheetId(activeTarget)}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    if (chosenId) void fetchOAuthSpreadsheet(chosenId, undefined, false);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Choose a spreadsheet...</option>
                  {spreadsheetsList.map((file) => (
                    <option key={file.id} value={file.id}>
                      {file.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form
              onSubmit={(e) => void handleLoadFromUrl(e)}
              className={`${
                mode === 'oauth' && spreadsheetsList.length > 0 ? 'lg:col-span-5' : 'lg:col-span-9'
              } flex items-end gap-2`}
            >
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {mode === 'public'
                    ? 'Public Google Sheet URL, Published-to-Web URL, or Spreadsheet ID'
                    : 'Private Google Sheet URL or Spreadsheet ID'}
                </label>
                <div className="relative">
                  <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
                    className="w-full pl-8 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loadingSheet}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {loadingSheet ? 'Fetching...' : 'Load Sheet'}
              </button>
              {mode === 'public' && (
                <button
                  type="button"
                  onClick={handleSaveAsDefault}
                  title="Remember this URL as your default auto-loading sheet"
                  className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border rounded-md whitespace-nowrap shrink-0 ${
                    defaultSheetUrl && defaultSheetUrl === (sheetUrlInput.trim() || activeTarget)
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                      : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>
                    {defaultSheetUrl && defaultSheetUrl === (sheetUrlInput.trim() || activeTarget)
                      ? 'Default Saved'
                      : 'Set Default'}
                  </span>
                </button>
              )}
              {mode === 'oauth' && (
                <button
                  type="button"
                  disabled={loadingSheet}
                  onClick={() => void handleAuthorizeAndListSheets()}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isAuthorized ? 'Refresh Drive' : 'Connect Drive'}
                </button>
              )}
            </form>

            {mode === 'public' && publicTabs.length > 0 && (
              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1 truncate">
                  Tab ({sheetTitle || 'Public Sheet'})
                </label>
                <select
                  value={selectedGid}
                  onChange={(e) => void handlePublicTabChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {publicTabs.map((tab) => (
                    <option key={tab.gid} value={tab.gid}>
                      {tab.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'oauth' && oauthTabs.length > 0 && (
              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1 truncate">
                  Tab ({sheetTitle || 'Drive Sheet'})
                </label>
                <select
                  value={selectedTab}
                  onChange={(e) => void handleOAuthTabChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {oauthTabs.map((tab) => (
                    <option key={tab} value={tab}>
                      {tab}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {recentSheets.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-slate-600">Recent:</span>
              {recentSheets.map((item) => (
                <button
                  key={`${item.mode}-${item.urlOrId}`}
                  type="button"
                  onClick={() => {
                    setMode(item.mode);
                    if (item.mode === 'public') {
                      void fetchPublicSpreadsheet(item.urlOrId, {
                        gid: item.gid,
                        sheetName: item.tabName,
                      });
                    } else {
                      void fetchOAuthSpreadsheet(item.urlOrId, item.tabName, false);
                    }
                  }}
                  className="text-[#1E3A5F] hover:underline truncate max-w-[220px]"
                >
                  {item.title || item.urlOrId}
                </button>
              ))}
            </div>
          )}

          {mode === 'public' && headers.length === 0 && (
            <p className="text-xs text-slate-500">
              Tip: In Google Sheets, set Share to <span className="font-medium text-slate-700">Anyone with the link can view</span> (or File → Share → Publish to web), then paste the URL above. Column mapping is auto-detected and remembered automatically.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 border border-dashed border-slate-300 rounded-md p-4 flex flex-col items-center justify-center text-center bg-slate-50/70">
            <Upload className="w-5 h-5 text-slate-500 mb-2" />
            <p className="text-xs font-medium text-slate-800">Upload a CSV exported from Google Sheets</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Supports multi-line cells, Google Form timestamps, and Drive image URLs.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleCsvFileUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
            >
              Choose CSV File
            </button>
          </div>
          <div className="lg:col-span-7 space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Or paste raw CSV rows directly
            </label>
            <textarea
              value={csvPasteText}
              onChange={(e) => setCsvPasteText(e.target.value)}
              rows={4}
              placeholder="Client Name,Email,Phone,Date of Birth,Time of Birth,Place of Birth"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
            />
            <button
              type="button"
              onClick={handleParsePastedCsv}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Parse Pasted CSV
            </button>
          </div>
        </div>
      )}

      {/* Sync Controls & Summary Bar */}
      {headers.length > 0 && (
        <div className="space-y-3 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 tabular-nums">
              <span>
                <strong className="text-slate-900">{parsedRows.length}</strong> rows found
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-amber-700">{newRows.length}</strong> new
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-emerald-700">{syncedCount}</strong> already synced
              </span>
              {lastFetchedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Updated {lastFetchedAt}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mode !== 'csv' && (
                <button
                  type="button"
                  disabled={loadingSheet}
                  onClick={() => void handleRefetch()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSheet ? 'animate-spin' : ''}`} />
                  <span>Re-Fetch</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleClearSheet}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                title="Disconnect current sheet"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                disabled={newRows.length === 0 || batchSyncing || importingRowNum !== null}
                onClick={() => void handleSyncAllNew(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sync New ({newRows.length})</span>
              </button>

              <button
                type="button"
                disabled={newRows.length === 0 || batchSyncing || importingRowNum !== null}
                onClick={() => void handleSyncAllNew(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {batchSyncing
                    ? batchProgress
                      ? `Processing ${batchProgress.done}/${batchProgress.total}...`
                      : 'Processing Batch...'
                    : `Import & Generate All (${newRows.length})`}
                </span>
              </button>
            </div>
          </div>

          {batchProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                <span>Batch progress</span>
                <span>
                  {batchProgress.done} / {batchProgress.total}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1E3A5F] transition-all duration-300"
                  style={{
                    width: `${Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              {mode !== 'csv' && (
                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => {
                      setAutoSync(e.target.checked);
                      persistConfig({ autoSync: e.target.checked });
                    }}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>Auto-sync new rows every 60s</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoOnboard}
                  onChange={(e) => {
                    setAutoOnboard(e.target.checked);
                    persistConfig({ autoOnboard: e.target.checked });
                  }}
                  className="rounded border-slate-300 text-[#1E3A5F]"
                />
                <span>Auto-assign Client ID</span>
              </label>

              {mode !== 'csv' && (
                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoGenerateReports}
                    onChange={(e) => {
                      setAutoGenerateReports(e.target.checked);
                      persistConfig({ autoGenerateReports: e.target.checked });
                    }}
                    className="rounded border-slate-300 text-[#1E3A5F]"
                  />
                  <span>Auto-generate reports</span>
                </label>
              )}

              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="text-[11px] font-medium text-slate-600">Narrative:</span>
                <select
                  value={phrasingMode}
                  onChange={(e) => {
                    const next = e.target.value as 'ai_hybrid' | 'deterministic';
                    setPhrasingMode(next);
                    persistConfig({ phrasingMode: next });
                  }}
                  className="px-2 py-1 text-[11px] font-medium border border-slate-300 rounded bg-white"
                >
                  <option value="ai_hybrid">Personalized Narrative</option>
                  <option value="deterministic">Template Only</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => setShowMappingEditor((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showMappingEditor ? 'Hide Column Map' : 'Column Mapping'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(['all', 'new', 'synced'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRowFilter(f)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      rowFilter === f
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f === 'all' ? 'All' : f === 'new' ? 'New' : 'Synced'}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rowSearch}
                  onChange={(e) => setRowSearch(e.target.value)}
                  placeholder="Filter rows..."
                  className="pl-7 pr-2.5 py-1 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F] w-40"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Column Mapping Editor */}
      {showMappingEditor && headers.length > 0 && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-900">
              Match Sheet Columns to EKASA Intake Fields
            </div>
            <button
              type="button"
              onClick={() => {
                const detected = autoDetectColumnMapping(headers);
                setColumnMapping(detected);
                persistConfig({ mapping: detected });
              }}
              className="text-[11px] font-medium text-[#1E3A5F] hover:underline"
            >
              Reset Auto-Detect
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SHEET_FIELD_LABELS.map((field) => {
              const currentCol = columnMapping[field.key];
              return (
                <div key={field.key}>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {field.label} {field.required ? '*' : ''}
                  </label>
                  <select
                    value={currentCol === undefined ? '' : String(currentCol)}
                    onChange={(e) => {
                      const val = e.target.value;
                      const next: SheetColumnMapping = { ...columnMapping };
                      if (val === '') delete next[field.key];
                      else next[field.key] = Number(val);
                      setColumnMapping(next);
                      persistConfig({ mapping: next });
                    }}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Not Mapped --</option>
                    {headers.map((h, idx) => (
                      <option key={`${idx}-${h}`} value={String(idx)}>
                        {h || `Column ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Parsed Rows Preview Table */}
      {parsedRows.length > 0 && (
        <div className="border border-slate-200 rounded-md overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium sticky top-0">
              <tr>
                <th className="py-2 px-3">Row</th>
                <th className="py-2 px-3">Client Details</th>
                <th className="py-2 px-3">Birth Details</th>
                <th className="py-2 px-3">Media Links</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No rows match your current filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ row, alreadyInCrm }) => {
                  const isImporting = importingRowNum === row.rowNumber;
                  const ext = rowExtractionMap[row.rowKey];
                  const modalityItems: Array<{
                    label: string;
                    linked: boolean;
                    state?: ModalityExtractionState;
                  }> = [
                    { label: 'Face', linked: Boolean(row.faceUrl), state: ext?.face },
                    {
                      label: 'Palm',
                      linked: Boolean(row.palmFrontUrl || row.palmSecondaryUrl),
                      state: ext?.palm,
                    },
                    { label: 'HW', linked: Boolean(row.handwritingUrl), state: ext?.handwriting },
                    { label: 'Voice', linked: Boolean(row.voiceUrl), state: ext?.voice },
                    { label: 'Chakra', linked: Boolean(row.geniusInsightsUrl), state: ext?.chakra },
                  ];

                  const stateDotClass = (linked: boolean, state?: ModalityExtractionState) => {
                    if (state === 'extracted') return 'bg-emerald-500';
                    if (state === 'error') return 'bg-rose-500';
                    if (state === 'chart_baseline') return 'bg-amber-500';
                    if (linked) return 'bg-sky-500';
                    return 'bg-slate-300';
                  };

                  const stateTitle = (label: string, linked: boolean, state?: ModalityExtractionState) => {
                    if (state === 'extracted') return `${label}: Extracted from client file`;
                    if (state === 'error') return `${label}: Extraction error (used fallback)`;
                    if (state === 'chart_baseline') return `${label}: Chart-aligned baseline`;
                    if (linked) return `${label}: Link detected (ready to analyze)`;
                    return `${label}: Not attached`;
                  };

                  return (
                    <tr key={`${row.rowNumber}-${row.rowKey}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                        #{row.rowNumber}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{row.clientName}</span>
                          {(() => {
                            const dup = findDuplicateAssessment(row, assessments);
                            if (!dup) return null;
                            return (
                              <span
                                title={`Matches ${dup.assessment.clientCode} (${dup.assessment.clientName}) via ${dup.reason}`}
                                className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200"
                              >
                                {dup.reason}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.clientPhone || 'No phone'} · {row.clientEmail || 'No email'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap">
                        {row.birthDate || '—'} · {row.birthTime || '—'} · {row.birthPlace || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          {modalityItems.map((m) => (
                            <span
                              key={m.label}
                              title={stateTitle(m.label, m.linked, m.state)}
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                m.state === 'extracted'
                                  ? 'text-emerald-800'
                                  : m.state === 'error'
                                    ? 'text-rose-700'
                                    : m.linked
                                      ? 'text-slate-700'
                                      : 'text-slate-400'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${stateDotClass(m.linked, m.state)}`}
                              />
                              <span>{m.label}</span>
                            </span>
                          ))}
                        </div>
                        {ext?.birdCombination && (
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5 tabular-nums">
                            {ext.birdCombination}
                            {ext.iaces
                              ? ` · IS ${ext.iaces.iq} / AS ${ext.iaces.aq} / CS ${ext.iaces.cq} / ES ${ext.iaces.eq}`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {ext?.reportGenerated ? (
                          <span className="text-xs font-semibold text-[#1E3A5F]">Report Ready</span>
                        ) : alreadyInCrm ? (
                          <span className="text-xs font-medium text-emerald-700">Synced</span>
                        ) : (
                          <span className="text-xs font-medium text-amber-700">Ready</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isImporting || batchSyncing}
                            onClick={() => void handleImportSingleRow(row, false)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-50"
                          >
                            <Download className="w-3 h-3" />
                            <span>{alreadyInCrm ? 'Re-Import' : 'Import'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isImporting || batchSyncing}
                            onClick={() => void handleImportSingleRow(row, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A5F] rounded hover:bg-[#162C49] disabled:opacity-50"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{isImporting ? 'Running...' : 'Generate'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

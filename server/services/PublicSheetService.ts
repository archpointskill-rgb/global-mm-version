export interface PublicSheetTab {
  name: string;
  gid: string;
}

export interface PublicSheetResult {
  spreadsheetId: string;
  isPublishedWebUrl: boolean;
  title: string;
  tabs: PublicSheetTab[];
  activeTab: string;
  gid: string;
  headers: string[];
  rows: string[][];
  rowCount: number;
  fetchedAt: string;
  csvUrlUsed: string;
}

interface ParsedSheetTarget {
  spreadsheetId: string;
  isPublishedWebUrl: boolean;
  gid: string;
  sheetName: string;
  directCsvUrl?: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{12,180}$/;

export function parsePublicSheetTarget(
  urlOrId: string,
  overrideGid?: string,
  overrideSheetName?: string
): ParsedSheetTarget | null {
  const raw = (urlOrId || '').trim();
  if (!raw) return null;

  let spreadsheetId = '';
  let isPublishedWebUrl = false;
  let gid = (overrideGid || '').trim().replace(/[^0-9]/g, '');
  let sheetName = (overrideSheetName || '').trim();
  let directCsvUrl: string | undefined;

  if (/^https?:\/\//i.test(raw)) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'docs.google.com') {
      return null;
    }

    const pubMatch = parsed.pathname.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
    const stdMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);

    if (pubMatch?.[1]) {
      spreadsheetId = pubMatch[1];
      isPublishedWebUrl = true;
      if (!gid) {
        gid = (parsed.searchParams.get('gid') || '').replace(/[^0-9]/g, '');
      }
      if (!sheetName) {
        sheetName = parsed.searchParams.get('sheet') || '';
      }
      if (parsed.pathname.endsWith('/pub') && parsed.searchParams.get('output') === 'csv') {
        directCsvUrl = parsed.toString();
      }
    } else if (stdMatch?.[1]) {
      spreadsheetId = stdMatch[1];
      if (!gid) {
        const searchGid = parsed.searchParams.get('gid') || '';
        const hashGidMatch = parsed.hash.match(/gid=([0-9]+)/);
        gid = (searchGid || hashGidMatch?.[1] || '').replace(/[^0-9]/g, '');
      }
      if (!sheetName) {
        sheetName = parsed.searchParams.get('sheet') || '';
      }
    } else {
      return null;
    }
  } else {
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!VALID_ID_RE.test(cleaned)) return null;
    spreadsheetId = cleaned;
    if (cleaned.startsWith('2PACX-')) {
      isPublishedWebUrl = true;
    }
  }

  if (!VALID_ID_RE.test(spreadsheetId)) return null;

  return {
    spreadsheetId,
    isPublishedWebUrl,
    gid,
    sheetName,
    directCsvUrl,
  };
}

/**
 * RFC-4180 compliant CSV parser that safely handles UTF-8 BOM, quoted commas,
 * escaped double quotes (""), and multi-line cells.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

async function fetchPublicSheetMetadata(
  target: ParsedSheetTarget
): Promise<{ title: string; tabs: PublicSheetTab[] }> {
  const metaUrl = target.isPublishedWebUrl
    ? `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(target.spreadsheetId)}/pubhtml`
    : `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/htmlview`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(metaUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EKASA-Global-SheetSync/2.2)',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return { title: '', tabs: [] };

    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].trim()) : '';
    const title = rawTitle
      .replace(/\s*-\s*Google\s+(Sheets|Drive)\s*$/i, '')
      .trim();

    const tabs: PublicSheetTab[] = [];
    const seen = new Set<string>();
    const tabRegex = /items\.push\(\{name:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?gid:\s*"([0-9]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = tabRegex.exec(html)) !== null) {
      const name = decodeHtmlEntities(m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\')).trim();
      const gid = m[2].trim();
      if (name && gid && !seen.has(gid)) {
        seen.add(gid);
        tabs.push({ name, gid });
      }
    }

    return { title, tabs };
  } catch {
    return { title: '', tabs: [] };
  }
}

export async function fetchPublicGoogleSheet(
  urlOrId: string,
  options?: { gid?: string; sheetName?: string }
): Promise<PublicSheetResult> {
  const target = parsePublicSheetTarget(urlOrId, options?.gid, options?.sheetName);
  if (!target) {
    throw new Error(
      'Invalid Google Sheets URL or ID. Paste a public link like https://docs.google.com/spreadsheets/d/...'
    );
  }

  const candidateUrls: string[] = [];

  if (target.directCsvUrl) {
    candidateUrls.push(target.directCsvUrl);
  }

  if (target.isPublishedWebUrl) {
    const params = new URLSearchParams({ output: 'csv' });
    if (target.gid) params.set('gid', target.gid);
    params.set('single', 'true');
    candidateUrls.push(
      `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(target.spreadsheetId)}/pub?${params.toString()}`
    );
    candidateUrls.push(
      `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(target.spreadsheetId)}/pub?output=csv`
    );
  } else {
    if (target.sheetName) {
      candidateUrls.push(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(target.sheetName)}`
      );
    }
    if (target.gid) {
      candidateUrls.push(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(target.gid)}`
      );
      candidateUrls.push(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/gviz/tq?tqx=out:csv&gid=${encodeURIComponent(target.gid)}`
      );
    } else {
      candidateUrls.push(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/export?format=csv`
      );
      candidateUrls.push(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(target.spreadsheetId)}/gviz/tq?tqx=out:csv`
      );
    }
  }

  const metaPromise = fetchPublicSheetMetadata(target);

  let csvText = '';
  let csvUrlUsed = '';
  let lastError = 'Unable to access spreadsheet.';

  for (const url of candidateUrls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; EKASA-Global-SheetSync/2.2)',
          Accept: 'text/csv,text/plain,*/*',
        },
      });
      clearTimeout(timer);

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          lastError =
            'This Google Sheet is private. Set sharing to "Anyone with the link can view" (or File → Share → Publish to web), or switch to Google Drive OAuth mode.';
        } else if (res.status === 404) {
          lastError = 'Spreadsheet not found. Double-check the Google Sheets URL or ID.';
        } else {
          lastError = `Google Sheets returned HTTP ${res.status}.`;
        }
        continue;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const body = await res.text();

      // Google redirects private sheets to an HTML sign-in page with HTTP 200
      const looksLikeHtmlLogin =
        contentType.includes('text/html') ||
        /^\s*<!doctype html/i.test(body) ||
        /^\s*<html/i.test(body) ||
        body.includes('accounts.google.com/ServiceLogin');

      if (looksLikeHtmlLogin) {
        lastError =
          'This Google Sheet requires sign-in. Set sharing to "Anyone with the link can view" (or Publish to web), or use the Google Drive OAuth tab.';
        continue;
      }

      if (body.length > 8 * 1024 * 1024) {
        throw new Error('Spreadsheet CSV exceeds the 8 MB sync limit.');
      }

      csvText = body;
      csvUrlUsed = url;
      break;
    } catch (err) {
      if (err instanceof Error && err.message.includes('8 MB')) {
        throw err;
      }
      lastError = err instanceof Error ? err.message : 'Network error fetching Google Sheet.';
    }
  }

  if (!csvUrlUsed) {
    throw new Error(lastError);
  }

  const meta = await metaPromise;
  const matrix = parseCsvMatrix(csvText);
  const headers = matrix.length > 0 ? matrix[0] : [];
  const rows =
    matrix.length > 1
      ? matrix.slice(1).map((r) => headers.map((_, idx) => (r[idx] ?? '').trim()))
      : [];

  const matchedTab = meta.tabs.find(
    (t) =>
      (target.gid && t.gid === target.gid) ||
      (target.sheetName && t.name.toLowerCase() === target.sheetName.toLowerCase())
  );

  const fallbackTabName = target.sheetName || matchedTab?.name || meta.tabs[0]?.name || 'Sheet1';
  const resolvedGid = target.gid || matchedTab?.gid || meta.tabs[0]?.gid || '0';
  const tabs: PublicSheetTab[] =
    meta.tabs.length > 0 ? meta.tabs : [{ name: fallbackTabName, gid: resolvedGid }];

  return {
    spreadsheetId: target.spreadsheetId,
    isPublishedWebUrl: target.isPublishedWebUrl,
    title: meta.title || 'Public Google Sheet',
    tabs,
    activeTab: fallbackTabName,
    gid: resolvedGid,
    headers,
    rows,
    rowCount: rows.length,
    fetchedAt: new Date().toISOString(),
    csvUrlUsed,
  };
}

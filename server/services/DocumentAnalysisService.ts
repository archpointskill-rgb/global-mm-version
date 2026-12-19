import { GoogleGenAI } from '@google/genai';

const DOC_MODEL = 'gemini-4-hydrogen';

const ALLOWED_DOC_MIMES = new Map<string, string>([
  ['application/pdf', 'PDF Document'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Word Document (.docx)',
  ],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Excel Spreadsheet (.xlsx)',
  ],
  [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'PowerPoint Deck (.pptx)',
  ],
  ['text/plain', 'Plain Text'],
  ['text/csv', 'CSV Spreadsheet'],
]);

const EXT_TO_MIME = new Map<string, string>([
  ['.pdf', 'application/pdf'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['.txt', 'text/plain'],
  ['.csv', 'text/csv'],
]);

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable document and file analysis.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveMimeType(fileName: string, providedMime?: string): string {
  const cleanMime = (providedMime || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_DOC_MIMES.has(cleanMime)) return cleanMime;
  const lowerName = fileName.toLowerCase();
  for (const [ext, mime] of EXT_TO_MIME.entries()) {
    if (lowerName.endsWith(ext)) return mime;
  }
  throw new Error(
    'Unsupported file format. Please upload a PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, or TXT file.'
  );
}

function stripDataUrlPrefix(base64OrDataUrl: string): string {
  const trimmed = base64OrDataUrl.trim();
  const match = trimmed.match(/^data:[^;]+;base64,(.+)$/s);
  return match ? match[1].trim() : trimmed;
}

const DOC_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      description: 'Short label describing what kind of document this is (e.g., Client Intake Form, Resume/CV, Assessment Workbook, Slide Deck).',
    },
    summary: {
      type: 'string',
      description: 'Clear 3-5 sentence executive summary strictly grounded in the uploaded document.',
    },
    keyPoints: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 8 concrete takeaways, figures, or action items from the document.',
    },
    extractedFields: {
      type: 'object',
      properties: {
        clientName: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        birthDate: { type: 'string' },
        birthTime: { type: 'string' },
        birthPlace: { type: 'string' },
        department: { type: 'string' },
        notes: { type: 'string' },
      },
      description: 'Any client onboarding fields directly found in the document; leave empty string if absent.',
    },
    structuredRows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
        },
        required: ['label', 'value'],
      },
      description: 'Up to 12 key-value facts, metrics, dates, or table highlights extracted from the document.',
    },
    answer: {
      type: 'string',
      description: 'Direct answer to the user question grounded strictly in the uploaded file, or empty string if no question was asked.',
    },
  },
  required: ['documentType', 'summary', 'keyPoints', 'extractedFields', 'structuredRows', 'answer'],
};

export interface DocumentAnalysisResult {
  fileName: string;
  mimeType: string;
  documentType: string;
  summary: string;
  keyPoints: string[];
  extractedFields: {
    clientName: string;
    email: string;
    phone: string;
    birthDate: string;
    birthTime: string;
    birthPlace: string;
    department: string;
    notes: string;
  };
  structuredRows: Array<{ label: string; value: string }>;
  answer: string;
  model: string;
  analyzedAtIso: string;
}

export async function analyzeUploadedDocument(params: {
  fileName: string;
  mimeType?: string;
  base64Data: string;
  question?: string;
}): Promise<DocumentAnalysisResult> {
  const ai = getClient();
  const safeName = params.fileName.trim().slice(0, 180) || 'uploaded-file';
  const resolvedMime = resolveMimeType(safeName, params.mimeType);
  const rawBase64 = stripDataUrlPrefix(params.base64Data);
  if (!rawBase64 || rawBase64.length < 16) {
    throw new Error('Uploaded file appears empty.');
  }

  const fileBytes = Buffer.from(rawBase64, 'base64');
  if (fileBytes.byteLength > 20 * 1024 * 1024) {
    throw new Error('File exceeds the 20 MB upload limit.');
  }

  const questionText = (params.question || '').trim();
  const userPrompt = [
    `Analyze the uploaded ${ALLOWED_DOC_MIMES.get(resolvedMime) || resolvedMime} named "${safeName}".`,
    'Extract a concise executive summary, concrete key points, key-value metrics/facts, and any client onboarding details (name, email, phone, birthDate, birthTime, birthPlace, department, notes) strictly grounded in the file.',
    'Do not fabricate any values not present in the document.',
    questionText
      ? `Answer this specific question strictly using the document content: "${questionText}"`
      : 'Set "answer" to an empty string because no specific question was provided.',
  ].join('\n');

  // Use inline base64 document block for files <= 10 MB; use Files API for larger files
  let documentBlock:
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; uri: string };
  let uploadedFileName: string | undefined;

  if (fileBytes.byteLength > 10 * 1024 * 1024) {
    const uploaded = await ai.files.upload({
      file: new Blob([new Uint8Array(fileBytes)], { type: resolvedMime }),
      config: { mimeType: resolvedMime, displayName: safeName },
    });
    if (!uploaded.uri) {
      throw new Error('Files API upload did not return a document URI.');
    }
    uploadedFileName = uploaded.name;
    documentBlock = {
      type: 'document',
      mime_type: resolvedMime,
      uri: uploaded.uri,
    };
  } else {
    documentBlock = {
      type: 'document',
      mime_type: resolvedMime,
      data: rawBase64,
    };
  }

  const isPlainText = resolvedMime === 'text/plain' || resolvedMime === 'text/csv';
  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; uri: string }
  > = isPlainText
    ? [
        {
          type: 'text',
          text: `Document content (${safeName}):\n${fileBytes.toString('utf-8').slice(0, 120000)}`,
        },
        { type: 'text', text: userPrompt },
      ]
    : [documentBlock, { type: 'text', text: userPrompt }];

  try {
    const interaction = await ai.interactions.create({
      model: DOC_MODEL,
      system_instruction:
        'You are a careful document analyst for EKASA Global (Arch Point Wellness Pvt. Ltd.). Summarize, extract structured fields, and answer questions strictly from the attached file with zero invented claims.',
      input: inputBlocks,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DOC_ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('Model returned an empty response while analyzing the document.');
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const ef =
      parsed.extractedFields && typeof parsed.extractedFields === 'object'
        ? (parsed.extractedFields as Record<string, unknown>)
        : {};
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

    return {
      fileName: safeName,
      mimeType: resolvedMime,
      documentType: str(parsed.documentType) || ALLOWED_DOC_MIMES.get(resolvedMime) || 'Document',
      summary: str(parsed.summary),
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 12)
        : [],
      extractedFields: {
        clientName: str(ef.clientName),
        email: str(ef.email),
        phone: str(ef.phone),
        birthDate: str(ef.birthDate),
        birthTime: str(ef.birthTime),
        birthPlace: str(ef.birthPlace),
        department: str(ef.department),
        notes: str(ef.notes),
      },
      structuredRows: Array.isArray(parsed.structuredRows)
        ? parsed.structuredRows
            .filter(
              (r): r is { label: unknown; value: unknown } =>
                Boolean(r && typeof r === 'object' && 'label' in r && 'value' in r)
            )
            .map((r) => ({ label: str(r.label), value: str(r.value) }))
            .filter((r) => r.label && r.value)
            .slice(0, 16)
        : [],
      answer: str(parsed.answer),
      model: DOC_MODEL,
      analyzedAtIso: new Date().toISOString(),
    };
  } finally {
    if (uploadedFileName) {
      try {
        await ai.files.delete({ name: uploadedFileName });
      } catch {
        // Non-fatal cleanup
      }
    }
  }
}

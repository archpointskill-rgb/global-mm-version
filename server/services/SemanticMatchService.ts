import { GoogleGenAI } from '@google/genai';

const EMBEDDING_MODEL = 'gemini-embedding-2';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable semantic search and matching.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function stripDataUrlPrefix(input: string, fallbackMime: string): {
  data: string;
  mimeType: string;
} {
  const trimmed = input.trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { mimeType: match[1].trim(), data: match[2].trim() };
  }
  return { mimeType: fallbackMime || 'image/png', data: trimmed };
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface SemanticMatchCandidate {
  id: string;
  title: string;
  subtitle?: string;
  text: string;
}

export interface SemanticMatchRequest {
  query?: string;
  mediaBase64?: string;
  mediaMimeType?: string;
  candidates: SemanticMatchCandidate[];
  topK?: number;
}

export interface SemanticMatchResult {
  id: string;
  title: string;
  subtitle?: string;
  similarity: number;
  matchPercent: number;
}

export async function rankCandidatesByEmbedding(
  request: SemanticMatchRequest
): Promise<{
  model: string;
  dimensions: number;
  matches: SemanticMatchResult[];
}> {
  const ai = getClient();
  const queryText = (request.query || '').trim();
  const hasMedia = Boolean(request.mediaBase64 && request.mediaBase64.trim().length > 40);

  if (!queryText && !hasMedia) {
    throw new Error('Provide a text query or upload an image/audio reference to match.');
  }

  const cleanCandidates = (request.candidates || [])
    .filter((c) => c && typeof c.id === 'string' && typeof c.text === 'string' && c.text.trim().length > 0)
    .slice(0, 60);

  if (cleanCandidates.length === 0) {
    return { model: EMBEDDING_MODEL, dimensions: 0, matches: [] };
  }

  // Build multimodal query contents for gemini-embedding-2
  const queryContents: Array<
    string | { inlineData: { data: string; mimeType: string } }
  > = [];
  if (queryText) {
    queryContents.push(queryText.slice(0, 4000));
  }
  if (hasMedia && request.mediaBase64) {
    const { data, mimeType } = stripDataUrlPrefix(
      request.mediaBase64,
      request.mediaMimeType || 'image/jpeg'
    );
    queryContents.push({
      inlineData: {
        data,
        mimeType,
      },
    });
  }

  // Embed query and candidates in parallel batches
  const [queryEmbedRes, candidateEmbedRes] = await Promise.all([
    ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: queryContents,
    }),
    ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: cleanCandidates.map((c) => c.text.slice(0, 2500)),
    }),
  ]);

  const queryVec = queryEmbedRes.embeddings?.[0]?.values;
  if (!queryVec || queryVec.length === 0) {
    throw new Error('Embedding service returned no vector for the search query.');
  }

  const candidateEmbeddings = candidateEmbedRes.embeddings || [];
  const scored: SemanticMatchResult[] = cleanCandidates.map((cand, idx) => {
    const vec = candidateEmbeddings[idx]?.values || [];
    const sim = vec.length > 0 ? cosineSimilarity(queryVec, vec) : 0;
    const clamped = Math.max(-1, Math.min(1, sim));
    return {
      id: cand.id,
      title: cand.title,
      subtitle: cand.subtitle,
      similarity: Number(clamped.toFixed(4)),
      matchPercent: Math.round(Math.max(0, Math.min(100, ((clamped + 1) / 2) * 100))),
    };
  });

  scored.sort((a, b) => b.similarity - a.similarity);
  const topK = Math.max(1, Math.min(cleanCandidates.length, request.topK || cleanCandidates.length));

  return {
    model: EMBEDDING_MODEL,
    dimensions: queryVec.length,
    matches: scored.slice(0, topK),
  };
}

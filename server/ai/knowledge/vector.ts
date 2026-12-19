import { openai } from '@ai-sdk/openai'
import { embedMany, embed } from 'ai'
import { LibSQLVector } from '@mastra/libsql'
import { PgVector } from '@mastra/pg'
import type { MastraVector } from '@mastra/core/vector'
import type { SemanticRanker } from './search'
import { ensureLocalDir } from '../runtime'

/** The knowledge base's own vector index. It holds equipment knowledge only; no workspace data is ever written to it. */
export const KB_INDEX = 'equipment_kb'
export const EMBED_MODEL = process.env.AI_EMBEDDING_MODEL ?? 'text-embedding-3-small'
export const EMBED_DIM = Number(process.env.AI_EMBEDDING_DIMENSION ?? 1536)

/** PostgreSQL (pgvector, in its own schema) when the API runs on PostgreSQL; otherwise a local libSQL file. */
export function createKbVector(): MastraVector<any> {
  const kind = (process.env.STORE ?? '').trim().toLowerCase()
  if ((kind === 'postgres' || kind === 'postgresql') && process.env.DATABASE_URL) return new PgVector({ id: 'sentry-kb-vector', connectionString: process.env.DATABASE_URL, schemaName: 'sentry_ai' })
  const url = process.env.AI_VECTOR_URL ?? 'file:server/data/knowledge.db'
  ensureLocalDir(url)
  return new LibSQLVector({ id: 'sentry-kb-vector', url })
}

export const embeddingsConfigured = () => Boolean(process.env.OPENAI_API_KEY)
export type Embedder = (texts: string[]) => Promise<number[][]>

export const openAiEmbedder: Embedder = async texts => {
  const out: number[][] = []
  for (let i = 0; i < texts.length; i += 64) out.push(...(await embedMany({ model: openai.embedding(EMBED_MODEL), values: texts.slice(i, i + 64), maxRetries: 3 })).embeddings)
  return out
}
const embedOne = async (text: string) => (await embed({ model: openai.embedding(EMBED_MODEL), value: text, maxRetries: 2 })).embedding

/** Semantic ranker over an existing index, or undefined when it cannot work (no OpenAI key). Errors are reported by KnowledgeBase.search, never thrown into a chat. */
export function semanticRanker(vector: MastraVector<any>, embedQuery: (q: string) => Promise<number[]> = embedOne): SemanticRanker | undefined {
  if (!embeddingsConfigured() && embedQuery === embedOne) return undefined
  let ready: Promise<boolean> | undefined
  const hasIndex = () => (ready ??= vector.listIndexes().then(l => l.includes(KB_INDEX), () => false))
  return async (query, topK) => {
    if (!(await hasIndex())) throw new Error('the knowledge index has not been built yet (run: npm run kb:ingest)')
    const rs = await vector.query({ indexName: KB_INDEX, queryVector: await embedQuery(query), topK })
    return rs.map(r => ({ id: String((r.metadata as { entryId?: string } | undefined)?.entryId ?? r.id), score: r.score }))
  }
}

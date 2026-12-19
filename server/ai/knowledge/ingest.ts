import type { MastraVector } from '@mastra/core/vector'
import type { LoadedEntry } from './loader'
import { EMBED_DIM, KB_INDEX, type Embedder } from './vector'

export interface IngestReport { total: number; added: number; updated: number; unchanged: number; embeddedCharacters: number; indexCount?: number }

/**
 * Builds or refreshes the knowledge index. Safe to run repeatedly: an entry whose content hash already matches the stored one is
 * skipped, so unchanged documents are never embedded (or paid for) twice. An entry's vector id is its entry id, so a changed
 * entry replaces its old vector rather than leaving a stale duplicate. Removing an entry's file does not remove its vector
 * (run with `--rebuild` to start the index from scratch).
 */
export async function ingestKnowledge(a: { entries: LoadedEntry[]; vector: MastraVector<any>; embed: Embedder; rebuild?: boolean; log?: (m: string) => void; dimension?: number }): Promise<IngestReport> {
  const { entries, vector, embed, log = () => {} } = a, dimension = a.dimension ?? EMBED_DIM
  if (a.rebuild && (await vector.listIndexes()).includes(KB_INDEX)) { await vector.deleteIndex({ indexName: KB_INDEX }); log('Deleted the existing index.') }
  await vector.createIndex({ indexName: KB_INDEX, dimension, metric: 'cosine' })
  const probe = Array.from({ length: dimension }, (_, i) => (i === 0 ? 1 : 0)) // any non-zero vector: only the metadata filter matters
  const todo: { e: LoadedEntry; isNew: boolean }[] = []
  for (const e of entries) {
    const found = await vector.query({ indexName: KB_INDEX, queryVector: probe, topK: 1, filter: { entryId: e.id } })
    const stored = found.find(r => (r.metadata as { entryId?: string })?.entryId === e.id)
    if (!stored) todo.push({ e, isNew: true }); else if ((stored.metadata as { hash?: string }).hash !== e.hash) todo.push({ e, isNew: false })
  }
  const report: IngestReport = { total: entries.length, added: todo.filter(t => t.isNew).length, updated: todo.filter(t => !t.isNew).length, unchanged: entries.length - todo.length, embeddedCharacters: todo.reduce((n, t) => n + t.e.passage.length, 0) }
  for (let i = 0; i < todo.length; i += 32) {
    const batch = todo.slice(i, i + 32), vectors = await embed(batch.map(t => t.e.passage))
    if (vectors.length !== batch.length || vectors.some(v => v.length !== dimension)) throw new Error(`The embedding model returned vectors of an unexpected size (wanted ${dimension}). Check AI_EMBEDDING_MODEL / AI_EMBEDDING_DIMENSION.`)
    await vector.upsert({ indexName: KB_INDEX, vectors, ids: batch.map(t => t.e.id), metadata: batch.map(({ e }) => ({ entryId: e.id, hash: e.hash, equipment: e.equipment, kind: e.kind, title: e.title, sources: e.sources.map(s => s.name).join(' | '), retrievedAt: e.sources.map(s => s.retrievedAt).sort().at(-1) })) })
    log(`Indexed ${Math.min(i + 32, todo.length)} of ${todo.length} changed entries…`)
  }
  report.indexCount = (await vector.describeIndex({ indexName: KB_INDEX })).count
  return report
}

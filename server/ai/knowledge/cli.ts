import { loadEnv } from '../../env'
import { ingestKnowledge } from './ingest'
import { loadEntries } from './loader'
import { KnowledgeBase } from './search'
import { createKbVector, embeddingsConfigured, EMBED_MODEL, openAiEmbedder } from './vector'

loadEnv()
const cmd = process.argv[2] ?? 'check'

async function main() {
  const entries = loadEntries(), kb = new KnowledgeBase(entries)
  const sources = new Set(entries.flatMap(e => e.sources.map(s => s.url ?? s.documentRef)))
  if (cmd === 'check') {
    console.log(`${entries.length} entries from ${sources.size} sources. All entries validate.`)
    for (const [c, n] of Object.entries(kb.coverage()).sort()) console.log(`  ${c.padEnd(18)} ${n}`)
    return
  }
  if (cmd === 'ingest') {
    if (!embeddingsConfigured()) throw new Error('OPENAI_API_KEY is not set, so entries cannot be embedded. Set it in .env (or the host environment) and run again. Keyword search works without it.')
    const vector = createKbVector(), report = await ingestKnowledge({ entries, vector, embed: openAiEmbedder, rebuild: process.argv.includes('--rebuild'), log: m => console.log(m) })
    console.log(`Embedding model ${EMBED_MODEL}. ${report.total} entries: ${report.added} added, ${report.updated} updated, ${report.unchanged} unchanged. Index now holds ${report.indexCount} vectors.`)
    await (vector as { close?: () => Promise<void> }).close?.()
    return
  }
  throw new Error(`Unknown command "${cmd}". Use: check | ingest [--rebuild]`)
}
main().catch(e => { console.error(`\n${e instanceof Error ? e.message : e}\n`); process.exit(1) })

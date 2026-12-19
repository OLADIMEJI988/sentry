// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LibSQLVector } from '@mastra/libsql'
import { describe, expect, it } from 'vitest'
import { ingestKnowledge } from './ingest'
import { loadEntries } from './loader'
import { categoryOf, KnowledgeBase } from './search'
import { KB_INDEX, semanticRanker } from './vector'

const src = { name: 'Test source', publisher: 'Test Publisher', documentType: 'technical-guide', url: 'https://example.com/doc', retrievedAt: '2026-12-17', section: '2' }
const entries = [
  { id: 'pump-cavitation', equipment: 'pump', kind: 'fault', title: 'Cavitation in centrifugal pumps', summary: 'Vapour bubbles form when suction pressure drops and collapse violently, damaging the impeller.', symptoms: ['Crackling or gravel-like noise', 'Rising vibration', 'Falling flow and head'], possibleCauses: ['Low NPSH available', 'Blocked suction strainer'], relatedSignals: ['Vibration', 'Pressure', 'Flow'], sources: [src] },
  { id: 'motor-bearing-wear', equipment: 'electric-motor', kind: 'fault', title: 'Bearing wear in electric motors', summary: 'Worn motor bearings raise vibration and temperature before they fail.', symptoms: ['Rising vibration', 'Bearing temperature increase'], sources: [src] },
  { id: 'general-lubrication', equipment: 'general', kind: 'preventive-maintenance', title: 'Lubrication basics for rotating equipment', summary: 'Too little, too much or contaminated grease are leading causes of premature bearing failure.', sources: [src] },
]
const dir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-')); fs.writeFileSync(path.join(d, 'a.json'), JSON.stringify(entries)); return d }

describe('the shipped knowledge base', () => {
  it('validates, cites every entry, and answers real questions with the right equipment first', async () => {
    const entries = loadEntries(), kb = new KnowledgeBase(entries)
    expect(entries.length).toBeGreaterThan(25)
    for (const e of entries) for (const s of e.sources) { expect(s.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(s.url ?? s.documentRef).toBeTruthy() }
    const pump = await kb.search('rumbling noise and high vibration, falling head, impeller pitting', { equipment: 'Pump' }); expect(pump.hits[0].id).toMatch(/^pump-cavitation/)
    const tx = await kb.search('acetylene found in oil sample', { equipment: 'Transformer' }); expect(tx.hits[0].equipment).toBe('transformer'); expect(tx.hits[0].sources[0].publisher).toMatch(/Reclamation/)
    const mot = await kb.search('motor overheating voltage unbalance', { equipment: 'Motor' }); expect(mot.hits.slice(0, 2).every(h => h.equipment === 'electric-motor')).toBe(true)
    const none = await kb.search('blade tip clearance', { equipment: 'Turbine' }); expect(none.entriesForCategory).toBe(0) // honest about what it does not cover
  })
})

describe('knowledge base', () => {
  it('validates entries and refuses bad or duplicate ones', () => {
    expect(loadEntries(dir())).toHaveLength(3)
    const d = dir(); fs.writeFileSync(path.join(d, 'b.json'), JSON.stringify([{ ...entries[0] }]))
    expect(() => loadEntries(d)).toThrow(/duplicate entry id/)
    const e = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-')); fs.writeFileSync(path.join(e, 'c.json'), JSON.stringify([{ ...entries[1], id: 'x-y', sources: [{ name: 'No location', publisher: 'P', documentType: 'technical-guide', retrievedAt: '2026-12-17' }] }]))
    expect(() => loadEntries(e)).toThrow(/url or a documentRef/)
  })

  it('maps Sentry types and free text to categories', () => {
    expect(categoryOf('Pump')).toBe('pump'); expect(categoryOf('Motor')).toBe('electric-motor'); expect(categoryOf('Fan')).toBe('fan-blower')
    expect(categoryOf('Ammonia refrigeration plant')).toBe('refrigeration'); expect(categoryOf('Widget')).toBeUndefined()
  })

  it('finds the right passage by symptom, weights the equipment asked about, and carries its citation', async () => {
    const kb = new KnowledgeBase(loadEntries(dir())), r = await kb.search('vibration and falling flow, gravel noise', { equipment: 'Pump' })
    expect(r.hits[0].id).toBe('pump-cavitation'); expect(r.hits[0].sources[0]).toMatchObject({ publisher: 'Test Publisher', url: 'https://example.com/doc', retrievedAt: '2026-12-17' })
    expect(r.retrieval).toBe('keyword'); expect(r.entriesForCategory).toBe(1)
    const m = await kb.search('rising vibration', { equipment: 'Motor' }); expect(m.hits[0].id).toBe('motor-bearing-wear')
    expect((await kb.search('grease contamination bearing life')).hits[0].id).toBe('general-lubrication')
    expect((await kb.search('zzzz qqqq')).hits).toEqual([]); expect((await kb.search('anything', { equipment: 'Turbine' })).entriesForCategory).toBe(0)
  })

  it('indexes into a real vector store once, skips unchanged entries, and re-embeds only what changed', async () => {
    const d = dir(), url = `file:${path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kbv-')), 'v.db')}`, vector = new LibSQLVector({ id: 'test-kb', url })
    let embedded = 0; const dim = 8
    const embed = async (ts: string[]) => ts.map(t => { embedded++; const v = Array(dim).fill(0); for (const ch of t) v[ch.charCodeAt(0) % dim] += 1; return v })
    const all = loadEntries(d)
    const r1 = await ingestKnowledge({ entries: all, vector, embed, dimension: dim }); expect(r1).toMatchObject({ added: 3, updated: 0, unchanged: 0, indexCount: 3 })
    const r2 = await ingestKnowledge({ entries: all, vector, embed, dimension: dim }); expect(r2).toMatchObject({ added: 0, updated: 0, unchanged: 3, indexCount: 3 }); expect(embedded).toBe(3)
    const edited = loadEntries(d).map(e => (e.id === 'pump-cavitation' ? { ...e, passage: e.passage + ' New advice.', hash: 'changed-hash' } : e))
    const r3 = await ingestKnowledge({ entries: edited, vector, embed, dimension: dim }); expect(r3).toMatchObject({ added: 0, updated: 1, unchanged: 2, indexCount: 3 }); expect(embedded).toBe(4)
    // semantic ranking merges with keyword results and still cites from the entry files
    const ranker = semanticRanker(vector, async q => (await embed([q]))[0])!
    const kb = new KnowledgeBase(all), r = await kb.search('cavitation', { semantic: ranker })
    expect(r.retrieval).toBe('keyword+semantic'); expect(r.hits[0].id).toBe('pump-cavitation'); expect(KB_INDEX).toBe('equipment_kb')
    await vector.close()
  })

  it('falls back to keyword search, and says why, when the semantic index is unavailable', async () => {
    const kb = new KnowledgeBase(loadEntries(dir())), r = await kb.search('bearing temperature', { semantic: async () => { throw new Error('the knowledge index has not been built yet') } })
    expect(r.retrieval).toBe('keyword'); expect(r.semanticError).toMatch(/not been built/); expect(r.hits.length).toBeGreaterThan(0)
  })
})

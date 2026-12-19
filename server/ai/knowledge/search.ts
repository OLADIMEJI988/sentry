import type { LoadedEntry } from './loader'
import { loadEntries } from './loader'

/** Equipment categories and the words people use for them (Sentry's own types included). 'general' is cross-cutting material. */
export const CATEGORIES: Record<string, string[]> = {
  pump: ['pump', 'pumps', 'centrifugal pump', 'positive displacement pump'],
  'electric-motor': ['motor', 'motors', 'electric motor', 'induction motor', 'ac motor'],
  compressor: ['compressor', 'compressors', 'air compressor', 'screw compressor', 'reciprocating compressor'],
  'fan-blower': ['fan', 'fans', 'blower', 'blowers', 'industrial fan', 'draft fan'],
  generator: ['generator', 'generators', 'alternator', 'genset', 'generator set'],
  turbine: ['turbine', 'turbines', 'steam turbine', 'gas turbine'],
  gearbox: ['gearbox', 'gearboxes', 'gear box', 'gear drive', 'speed reducer', 'reducer'],
  bearing: ['bearing', 'bearings', 'rolling element bearing', 'plain bearing', 'journal bearing'],
  valve: ['valve', 'valves', 'control valve', 'actuator', 'actuated valve', 'check valve', 'relief valve'],
  'heat-exchanger': ['heat exchanger', 'heat exchangers', 'shell and tube', 'plate heat exchanger', 'cooler', 'condenser'],
  conveyor: ['conveyor', 'conveyors', 'belt conveyor', 'conveyor belt'],
  'hydraulic-system': ['hydraulic', 'hydraulics', 'hydraulic system', 'hydraulic pump', 'hydraulic cylinder'],
  'pneumatic-system': ['pneumatic', 'pneumatics', 'pneumatic system', 'compressed air system', 'air cylinder'],
  refrigeration: ['refrigeration', 'industrial refrigeration', 'chiller', 'chillers', 'ammonia refrigeration', 'refrigeration system'],
  boiler: ['boiler', 'boilers', 'steam boiler'],
  transformer: ['transformer', 'transformers', 'power transformer', 'distribution transformer'],
  general: [],
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Which category a free-text equipment type belongs to (Sentry type, a model description...), longest phrase first. Undefined when unknown. */
export function categoryOf(text: string | undefined): string | undefined {
  if (!text) return undefined
  const t = text.toLowerCase().trim()
  if (CATEGORIES[t]) return t
  const phrases = Object.entries(CATEGORIES).flatMap(([c, ws]) => ws.map(w => [w, c] as const)).sort((a, b) => b[0].length - a[0].length)
  return phrases.find(([w]) => new RegExp(`(^|[^a-z])${esc(w)}($|[^a-z])`).test(t))?.[1]
}

const STOP = new Set('a an the and or of to in on for with is are was were be been it its this that these those at by from as but not no do does did how what why when which can could should would may might will has have had than then so if into over under about my our your their there here also any more most such very'.split(' '))
const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 4 && w.endsWith('es') && /(ss|sh|ch|x)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
export const tokenize = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem)

interface Indexed { e: LoadedEntry; tf: Map<string, number> }
const FIELD_WEIGHT = { title: 4, tags: 3, summary: 2, symptoms: 2, causes: 2, other: 1 }

function indexOf(entries: LoadedEntry[]) {
  const docs: Indexed[] = [], df = new Map<string, number>()
  for (const e of entries) {
    const tf = new Map<string, number>(), add = (txt: string | undefined, w: number) => { for (const t of tokenize(txt ?? '')) tf.set(t, (tf.get(t) ?? 0) + w) }
    add(e.title, FIELD_WEIGHT.title); add([e.equipment.replace(/-/g, ' '), ...(e.keywords ?? []), ...(e.relatedSignals ?? [])].join(' '), FIELD_WEIGHT.tags)
    add(e.summary, FIELD_WEIGHT.summary); add(e.symptoms?.join(' '), FIELD_WEIGHT.symptoms); add(e.possibleCauses?.join(' '), FIELD_WEIGHT.causes)
    add([...(e.diagnostics ?? []), ...(e.actions ?? []), ...(e.cautions ?? [])].join(' '), FIELD_WEIGHT.other)
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)
    docs.push({ e, tf })
  }
  return { docs, df, n: entries.length }
}

export interface KbSource { name: string; publisher: string; documentType: string; url?: string; documentRef?: string; manufacturer?: string; publishedOrRevision?: string; retrievedAt: string; section?: string }
export interface KbHit { id: string; title: string; equipment: string; kind: string; passage: string; relatedSignals?: string[]; sources: KbSource[]; score: number; matchedBy: 'keyword' | 'semantic' | 'both' }
/** Optional semantic ranker (the vector index). It only returns entry ids and scores; passages and citations always come from the entry files. */
export type SemanticRanker = (query: string, topK: number) => Promise<{ id: string; score: number }[]>

export class KnowledgeBase {
  private ix
  constructor(public readonly entries: LoadedEntry[] = loadEntries()) { this.ix = indexOf(entries) }

  /** How many entries exist per equipment category: lets the assistant say "the knowledge base has nothing on this" truthfully. */
  coverage() { return this.entries.reduce<Record<string, number>>((m, e) => ((m[e.equipment] = (m[e.equipment] ?? 0) + 1), m), {}) }

  private keyword(query: string, equipment: string | undefined, kind: string | undefined) {
    const q = [...new Set(tokenize(query))]; if (!q.length) return []
    const avgLen = this.ix.docs.reduce((a, d) => a + [...d.tf.values()].reduce((x, y) => x + y, 0), 0) / Math.max(1, this.ix.n)
    return this.ix.docs.filter(d => !kind || d.e.kind === kind).map(d => {
      const len = [...d.tf.values()].reduce((x, y) => x + y, 0)
      let s = 0
      for (const t of q) { const f = d.tf.get(t); if (f) s += Math.log(1 + (this.ix.n - (this.ix.df.get(t) ?? 0) + 0.5) / ((this.ix.df.get(t) ?? 0) + 0.5)) * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (len / avgLen)))) }
      // The equipment named in the question matters most; cross-cutting entries stay eligible; other equipment is damped, not hidden.
      if (equipment) s *= d.e.equipment === equipment ? 1.7 : d.e.equipment === 'general' ? 1 : 0.45
      return { id: d.e.id, score: s }
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)
  }

  async search(query: string, opts: { equipment?: string; kind?: string; topK?: number; semantic?: SemanticRanker } = {}) {
    const topK = Math.min(10, Math.max(1, opts.topK ?? 5)), equipment = categoryOf(opts.equipment) ?? opts.equipment?.toLowerCase()
    const kw = this.keyword(query, equipment, opts.kind), ranks = new Map<string, { rrf: number; kw?: number; sem?: number }>()
    const bump = (id: string, rank: number, k: 'kw' | 'sem') => { const r = ranks.get(id) ?? { rrf: 0 }; r.rrf += 1 / (60 + rank); r[k] = rank; ranks.set(id, r) }
    kw.slice(0, 30).forEach((x, i) => bump(x.id, i, 'kw'))
    let retrieval: 'keyword' | 'keyword+semantic' = 'keyword', semanticError: string | undefined
    if (opts.semantic) {
      try {
        const byId = new Map(this.entries.map(e => [e.id, e]))
        const sem = (await opts.semantic(query, 30)).filter(x => byId.has(x.id) && (!opts.kind || byId.get(x.id)!.kind === opts.kind))
        // The same equipment weighting as keyword search, so a motor passage cannot outrank a pump one for a pump question.
        const adj = sem.map(x => ({ id: x.id, score: x.score * (equipment ? (byId.get(x.id)!.equipment === equipment ? 1.15 : byId.get(x.id)!.equipment === 'general' ? 1 : 0.8) : 1) })).sort((a, b) => b.score - a.score)
        adj.slice(0, 30).forEach((x, i) => bump(x.id, i, 'sem')); retrieval = 'keyword+semantic'
      } catch (e) { semanticError = e instanceof Error ? e.message : 'semantic search failed' }
    }
    const byId = new Map(this.entries.map(e => [e.id, e]))
    const hits: KbHit[] = [...ranks].sort((a, b) => b[1].rrf - a[1].rrf).slice(0, topK).map(([id, r]) => {
      const e = byId.get(id)!
      return { id, title: e.title, equipment: e.equipment, kind: e.kind, passage: e.passage, relatedSignals: e.relatedSignals, sources: e.sources.map(s => ({ name: s.name, publisher: s.publisher, documentType: s.documentType, url: s.url, documentRef: s.documentRef, manufacturer: s.manufacturer, publishedOrRevision: s.publishedOrRevision, retrievedAt: s.retrievedAt, section: s.section })), score: Number(r.rrf.toFixed(4)), matchedBy: r.kw !== undefined && r.sem !== undefined ? 'both' : r.sem !== undefined ? 'semantic' : 'keyword' }
    })
    return { retrieval, semanticError, equipmentCategory: equipment, entriesForCategory: equipment ? this.coverage()[equipment] ?? 0 : undefined, hits }
  }
}

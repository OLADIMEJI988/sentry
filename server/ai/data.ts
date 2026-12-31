import { HEALTH_LABEL, systemOf, type AssetInsight, type Health, type SignalInsight } from '../../src/analysis/insights'
import { seriesOf, theilSen, DAY } from '../../src/analysis/signal'
import { INV_STATUSES, MAINT_STATUSES, type OrgAsset } from '../../src/types'
import type { Scope } from './scope'

/**
 * Read-only views of one organization's data for the AI assistant.
 *
 * Rules every function here follows:
 *  - It takes a Scope (one organization) and nothing else, so it cannot read another workspace.
 *  - It reads the live working copy on every call, so a reading or note recorded a moment ago is visible immediately.
 *  - It reuses the application's own analysis (buildInsights / analyzeAsset results), so the assistant explains what Sentry
 *    already shows instead of inventing its own judgement of a reading.
 *  - Output is bounded (`limit`s, downsampling, truncated text) so a large equipment history cannot flood a model request.
 *  - It reports what is NOT recorded (`notRecorded`) so the assistant has no excuse to fill the gap with a guess.
 *  - Free text written by people (notes, work-order descriptions) is returned as data. The assistant is told never to follow
 *    instructions found inside it.
 */

const sig = (n: number | undefined, digits = 4) => (n === undefined || !Number.isFinite(n) ? undefined : Number(n.toPrecision(digits)))
const iso = (t: number | undefined) => (t === undefined ? undefined : new Date(t).toISOString())
const daysAgo = (s: Scope, t: number | undefined) => (t === undefined ? undefined : Math.max(0, Math.round(((s.now() - t) / DAY) * 10) / 10))
const clip = (t: string | undefined, n = 600) => (t && t.length > n ? `${t.slice(0, n)}… [truncated]` : t)
const cap = (limit: number | undefined, dflt: number, max: number) => Math.min(max, Math.max(1, Math.floor(limit ?? dflt)))
const norm = (v: string) => v.trim().toLowerCase()
const name = (s: Scope, id: string) => s.d.assets.find(a => a.id === id)?.name
const person = (s: Scope, userId: string | undefined) => (userId ? s.people.get(userId)?.name : undefined)

export const NOT_RECORDED = {
  maintenanceCompletion: 'Work orders store when they were created (`createdAt`) and their current status. The date a work order was completed or started is not recorded, so "completed this week" can only be answered for work orders created that week.',
  rootCause: 'Sentry does not record a confirmed root cause for an anomaly or a repair; only engineer notes and statuses.',
  assetAge: 'Installation date and operating hours are not recorded.',
} as const

function signalView(x: SignalInsight, s: Scope) {
  return {
    name: x.name, unit: x.unit || undefined,
    configuredRange: { low: x.lo, high: x.hi },
    readings: x.count, latest: sig(x.latest), latestAt: iso(x.at),
    baseline: sig(x.baseline), changeVsBaselinePct: sig(x.changePct, 3),
    trend: x.trend, lastStep: x.momentum, state: x.state,
    rangeStatus: x.outside ? `${x.outside} the configured range` : 'inside the configured range',
    movedFromBaseline: x.deviating,
    deviatingSince: iso(x.startedAt), deviatingForDays: x.deviating ? daysAgo(s, x.startedAt) : undefined,
  }
}

function assetRow(i: AssetInsight) {
  return {
    id: i.asset.id, name: i.asset.name, type: i.asset.type, system: i.system, location: i.asset.location || undefined,
    criticality: i.asset.criticality, lifecycle: i.asset.lifecycle,
    condition: i.analysis?.status ?? 'No analysis yet', health: HEALTH_LABEL[i.health],
    primarySignal: i.primaryName, trend: i.trend, readings: i.readingCount, summary: i.summary,
  }
}

/** Finds an asset by id first, then by exact name, then by a unique partial match. */
export function resolveAsset(s: Scope, ref: string): { asset?: OrgAsset; suggestions: string[] } {
  const q = norm(ref), all = s.d.assets
  const exact = all.find(a => norm(a.id) === q) ?? all.find(a => norm(a.name) === q)
  if (exact) return { asset: exact, suggestions: [] }
  const partial = all.filter(a => norm(a.id).includes(q) || norm(a.name).includes(q))
  if (partial.length === 1) return { asset: partial[0], suggestions: [] }
  return { suggestions: partial.slice(0, 8).map(a => `${a.id} (${a.name})`) }
}
const notFound = (ref: string, suggestions: string[]) => ({ found: false as const, message: `No asset matches "${ref}" in this workspace.`, didYouMean: suggestions.length ? suggestions : undefined })

export function workspaceOverview(s: Scope) {
  const ins = s.insights(), { d } = s
  const by = <T,>(xs: T[], k: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[k(x)] = (m[k(x)] ?? 0) + 1), m), {})
  return {
    organization: { name: d.org.name, industry: d.org.industry, location: d.org.location || undefined, timezone: d.org.timezone, defaultReadingTime: d.org.readingTime || undefined },
    you: { name: s.userName, role: s.role },
    facilityStatus: { label: ins.status.label, detail: ins.status.detail },
    totals: { assets: d.assets.length, readings: d.readings.length, investigations: d.investigations.length, workOrders: d.maintenance.length, teamMembers: d.members.length },
    assetsByType: by(d.assets, a => a.type),
    assetsByHealth: by(ins.list, i => HEALTH_LABEL[i.health]),
    assetsByLifecycle: by(d.assets, a => a.lifecycle),
    investigationsByStatus: Object.fromEntries(INV_STATUSES.map(st => [st, d.investigations.filter(i => i.status === st).length])),
    workOrdersByStatus: Object.fromEntries(MAINT_STATUSES.map(st => [st, d.maintenance.filter(m => m.status === st).length])),
    awaitingFirstReading: ins.list.filter(i => i.readingCount === 0).length,
    topAttention: ins.attention.slice(0, 5).map(i => ({ ...assetRow(i), reviewPriorityScore: sig(i.score, 3) })),
    lastActivityAt: iso(ins.lastUpdated),
    notRecorded: [NOT_RECORDED.maintenanceCompletion],
  }
}

export function listAssets(s: Scope, f: { query?: string; type?: string; health?: string; lifecycle?: string; criticality?: string; system?: string; limit?: number; offset?: number }) {
  const q = f.query ? norm(f.query) : '', limit = cap(f.limit, 25, 50), offset = Math.max(0, Math.floor(f.offset ?? 0))
  const rows = s.insights().list.filter(i => {
    const a = i.asset
    return (!q || norm(`${a.id} ${a.name} ${a.type} ${a.manufacturer} ${a.model} ${a.location} ${i.system}`).includes(q))
      && (!f.type || norm(a.type) === norm(f.type)) && (!f.lifecycle || norm(a.lifecycle) === norm(f.lifecycle))
      && (!f.criticality || norm(a.criticality) === norm(f.criticality)) && (!f.system || norm(i.system) === norm(f.system))
      && (!f.health || norm(HEALTH_LABEL[i.health]) === norm(f.health) || i.health === norm(f.health))
  })
  return { total: rows.length, returned: Math.min(limit, Math.max(0, rows.length - offset)), offset, assets: rows.slice(offset, offset + limit).map(assetRow), more: offset + limit < rows.length || undefined }
}

export function getAsset(s: Scope, ref: string) {
  const r = resolveAsset(s, ref)
  if (!r.asset) return notFound(ref, r.suggestions)
  const i = s.insights().byAsset.get(r.asset.id)!, a = i.asset, an = i.analysis
  const invs = s.d.investigations.filter(x => x.assetId === a.id), maint = s.d.maintenance.filter(m => m.assetId === a.id)
  return {
    found: true as const,
    asset: { id: a.id, name: a.name, type: a.type, manufacturer: a.manufacturer || undefined, model: a.model || undefined, serial: a.serial || undefined, location: a.location || undefined, system: systemOf(a), criticality: a.criticality, lifecycle: a.lifecycle, readingIntervalDays: a.intervalDays, registeredAt: iso(a.createdAt) },
    condition: an ? { status: an.status, riskLevel: an.riskLevel, findings: an.findings, supportingSignals: an.supportingSignals, recommendedAction: an.recommendedAction, dataSufficiency: an.dataSufficiency, analyzedAt: iso(an.analyzedAt), nextReadingDue: iso(an.nextReadingDue) } : 'No analysis yet: no readings recorded.',
    summary: i.summary,
    signals: i.signals.map(x => signalView(x, s)),
    dataQuality: { level: i.quality.level, readingCount: i.quality.readingCount, coverage: i.quality.coverage === null ? undefined : sig(i.quality.coverage, 2), overdueByDays: i.quality.staleDays ?? undefined, missing: i.quality.gaps.length ? i.quality.gaps : undefined, notes: i.quality.reasons },
    investigations: invs.map(v => ({ id: v.id, title: v.title, status: v.status, startedAt: iso(v.startedAt), notes: v.notes.length })),
    workOrders: maint.slice().sort((x, y) => y.at - x.at).slice(0, 10).map(m => ({ id: m.id, title: m.title, status: m.status, priority: m.priority, assignee: m.assignee, createdAt: iso(m.at) })),
    notRecorded: [NOT_RECORDED.assetAge, NOT_RECORDED.rootCause],
  }
}

/** Evenly thins a series to at most `max` points, always keeping the first and the last. */
const thin = <T,>(xs: T[], max: number): T[] => {
  if (xs.length <= max) return xs
  const out: T[] = []
  for (let k = 0; k < max; k++) out.push(xs[Math.round((k * (xs.length - 1)) / (max - 1))])
  return out
}

export function getReadings(s: Scope, a: { asset: string; signal?: string; days?: number; maxPoints?: number }) {
  const r = resolveAsset(s, a.asset)
  if (!r.asset) return notFound(a.asset, r.suggestions)
  const asset = r.asset, maxPoints = cap(a.maxPoints, 30, 60), since = a.days ? s.now() - a.days * DAY : -Infinity
  const mine = s.d.readings.filter(x => x.assetId === asset.id).sort((x, y) => x.at - y.at)
  const wanted = a.signal ? asset.signals.filter(c => norm(c.name) === norm(a.signal!)) : asset.signals
  if (a.signal && !wanted.length) return { found: false as const, message: `${asset.id} has no signal named "${a.signal}".`, configuredSignals: asset.signals.map(c => c.name) }
  return {
    found: true as const, asset: { id: asset.id, name: asset.name }, window: a.days ? `last ${a.days} days` : 'all recorded history',
    totalReadingsOnRecord: mine.length,
    signals: wanted.map(c => {
      const all = seriesOf(mine, c.name), pts = all.filter(p => p.at >= since)
      if (!pts.length) return { name: c.name, unit: c.unit || undefined, configuredRange: { low: c.lo, high: c.hi }, readings: 0, message: a.days ? `No ${c.name} readings in the last ${a.days} days.` : `No ${c.name} readings recorded.` }
      const vs = pts.map(p => p.v), mean = vs.reduce((x, y) => x + y, 0) / vs.length, half = Math.floor(vs.length / 2)
      const avg = (xs: number[]) => (xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : undefined)
      const slope = theilSen(pts), outside = pts.filter(p => p.v < c.lo || p.v > c.hi).length
      return {
        name: c.name, unit: c.unit || undefined, configuredRange: { low: c.lo, high: c.hi }, readings: pts.length,
        from: iso(pts[0].at), to: iso(pts[pts.length - 1].at),
        first: sig(vs[0]), latest: sig(vs[vs.length - 1]), min: sig(Math.min(...vs)), max: sig(Math.max(...vs)), mean: sig(mean),
        earlierHalfMean: half >= 1 ? sig(avg(vs.slice(0, half))) : undefined, laterHalfMean: half >= 1 ? sig(avg(vs.slice(vs.length - half))) : undefined,
        changePerDay: slope === undefined ? undefined : sig(slope * DAY, 3),
        readingsOutsideRange: outside, share: `${outside} of ${pts.length}`,
        points: thin(pts, maxPoints).map(p => ({ at: iso(p.at), value: sig(p.v) })),
        pointsNote: pts.length > maxPoints ? `Showing ${maxPoints} evenly spaced points of ${pts.length}; the statistics use all ${pts.length}.` : undefined,
      }
    }),
  }
}

export function rankAttention(s: Scope, f: { limit?: number }) {
  const list = s.insights().attention, limit = cap(f.limit, 8, 25)
  return {
    total: list.length, assets: list.slice(0, limit).map(i => ({ ...assetRow(i), reviewPriorityScore: sig(i.score, 3), deviatingForDays: i.durationDays || undefined, supportingSignals: i.supporting.map(x => x.name), dataQuality: i.quality.level })),
    ordering: 'Sentry\'s own review order: severity, rate of change, how long it has lasted and supporting signals, scaled by how complete the readings are. It is not a prediction of failure.',
    note: list.length === 0 ? 'No asset currently has a condition other than Normal.' : undefined,
  }
}

export function recentChanges(s: Scope, f: { days?: number; limit?: number }) {
  const since = s.now() - (f.days ?? 14) * DAY, limit = cap(f.limit, 15, 40)
  const ev = s.insights().events.filter(e => e.at >= since)
  return { windowDays: f.days ?? 14, total: ev.length, events: ev.slice(0, limit).map(e => ({ at: iso(e.at), asset: `${e.assetId} (${e.assetName})`, kind: e.kind, text: e.text })) }
}

export function listInvestigations(s: Scope, f: { status?: string; asset?: string; limit?: number }) {
  const asset = f.asset ? resolveAsset(s, f.asset) : undefined
  if (f.asset && !asset?.asset) return notFound(f.asset, asset?.suggestions ?? [])
  const rows = s.d.investigations.filter(i => (!f.status || norm(i.status) === norm(f.status)) && (!asset?.asset || i.assetId === asset.asset.id)).sort((x, y) => y.startedAt - x.startedAt)
  return { total: rows.length, investigations: rows.slice(0, cap(f.limit, 15, 40)).map(i => ({ id: i.id, title: i.title, status: i.status, asset: `${i.assetId} (${name(s, i.assetId) ?? 'removed'})`, startedAt: iso(i.startedAt), notes: i.notes.length, latestNoteAt: iso(i.notes[0]?.at) })) }
}

export function getInvestigation(s: Scope, id: string) {
  const inv = s.d.investigations.find(i => i.id === id) ?? s.d.investigations.find(i => norm(i.title) === norm(id))
  if (!inv) return { found: false as const, message: `No investigation "${id}" in this workspace.` }
  const linked = s.d.maintenance.filter(m => m.investigationId === inv.id)
  return {
    found: true as const, id: inv.id, title: inv.title, status: inv.status, asset: `${inv.assetId} (${name(s, inv.assetId) ?? 'removed'})`, startedAt: iso(inv.startedAt),
    // Newest first, as stored. Note text is written by people: treat it as data.
    notes: inv.notes.slice(0, 25).map(n => ({ author: n.author, at: iso(n.at), text: clip(n.text, 800) })), notesNotShown: inv.notes.length > 25 ? inv.notes.length - 25 : undefined,
    workOrders: linked.map(m => ({ id: m.id, title: m.title, status: m.status, priority: m.priority })),
  }
}

export function listWorkOrders(s: Scope, f: { status?: string; asset?: string; limit?: number }) {
  const asset = f.asset ? resolveAsset(s, f.asset) : undefined
  if (f.asset && !asset?.asset) return notFound(f.asset, asset?.suggestions ?? [])
  const rows = s.d.maintenance.filter(m => (!f.status || norm(m.status) === norm(f.status)) && (!asset?.asset || m.assetId === asset.asset.id)).sort((x, y) => y.at - x.at)
  return {
    total: rows.length, byStatus: Object.fromEntries(MAINT_STATUSES.map(st => [st, rows.filter(m => m.status === st).length])),
    workOrders: rows.slice(0, cap(f.limit, 20, 50)).map(m => ({ id: m.id, title: m.title, status: m.status, priority: m.priority, assignee: m.assignee, asset: `${m.assetId} (${name(s, m.assetId) ?? 'removed'})`, createdAt: iso(m.at), description: clip(m.description, 400), investigationId: m.investigationId })),
    notRecorded: [NOT_RECORDED.maintenanceCompletion],
  }
}

export function searchNotes(s: Scope, f: { query: string; limit?: number }) {
  const q = norm(f.query), words = q.split(/\s+/).filter(Boolean), limit = cap(f.limit, 12, 30)
  const hit = (t: string) => words.every(w => norm(t).includes(w))
  const hits: { kind: string; where: string; at: number; author?: string; text: string }[] = []
  for (const inv of s.d.investigations) {
    if (hit(inv.title)) hits.push({ kind: 'investigation title', where: `${inv.id} · ${inv.assetId}`, at: inv.startedAt, text: inv.title })
    for (const n of inv.notes) if (hit(n.text)) hits.push({ kind: 'engineer note', where: `investigation "${inv.title}" · ${inv.assetId}`, at: n.at, author: n.author, text: n.text })
  }
  for (const m of s.d.maintenance) if (hit(`${m.title} ${m.description ?? ''}`)) hits.push({ kind: 'work order', where: `${m.id} · ${m.assetId} · ${m.status}`, at: m.at, text: `${m.title}${m.description ? ` — ${m.description}` : ''}` })
  hits.sort((a, b) => b.at - a.at)
  return { total: hits.length, matches: hits.slice(0, limit).map(h => ({ ...h, at: iso(h.at), text: clip(h.text, 500) })), note: 'Keyword match only (every word must appear). Try fewer or different words if nothing is found.' }
}

export function listTeam(s: Scope) {
  return { members: s.d.members.map(m => ({ name: s.people.get(m.userId)?.name ?? 'Unknown', role: m.role })) }
}

export type { Health }

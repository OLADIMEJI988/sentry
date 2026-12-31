import type { Analysis, Condition, MaintenanceRecord, OrgAsset, OrgInvestigation, Reading, SignalConfig } from '../types'
import { assessSignal, bandOf, DEVIATION_SHIFT, SEVERE_EXCURSION, seriesOf, TREND_SHIFT } from './signal'

/**
 * Presentation-side derivations for an organization workspace.
 *
 * Everything here is computed from the organization's own assets, readings, analyses, investigations and
 * maintenance records: nothing is stored, seeded or copied from the demo dataset. Where the data cannot
 * support a statement (too few readings, no values for a signal) the result says so instead of guessing.
 * `analyzeAsset` remains the single source of an asset's condition; this module explains and ranks it.
 */
const DAY = 864e5

export type Health = 'normal' | 'monitor' | 'investigate' | 'critical' | 'unknown'
export const HEALTH_RANK: Record<Health, number> = { critical: 4, investigate: 3, monitor: 2, normal: 1, unknown: 0 }
export const HEALTH_LABEL: Record<Health, string> = { normal: 'Stable', monitor: 'Monitor', investigate: 'Investigate', critical: 'Critical', unknown: 'Awaiting data' }
export const healthOf = (c?: Condition): Health => (!c ? 'unknown' : c === 'Normal' ? 'normal' : c === 'Monitor' ? 'monitor' : c === 'Critical' || c === 'High risk' ? 'critical' : 'investigate')
export const worst = (hs: Health[]): Health => hs.reduce<Health>((w, h) => (HEALTH_RANK[h] > HEALTH_RANK[w] ? h : w), 'unknown')

export type TrendDir = 'increasing' | 'decreasing' | 'stable' | 'unknown'
export type SignalState = 'Normal' | 'Rising' | 'Falling' | 'Elevated' | 'Anomalous' | 'Low' | 'Very low' | 'No data'
export interface SignalInsight extends SignalConfig {
  count: number
  latest?: number
  at?: number
  /** Median of the older half of up to 20 in-range readings before the latest one (see signal.ts). */
  baseline?: number
  /** Latest value versus baseline, in percent. Undefined until there are at least 3 readings. */
  changePct?: number
  /** Latest value versus baseline as a share of the operating band: what trend and deviation are judged on. */
  shift?: number
  trend: TrendDir
  /** Direction of the most recent step (latest vs the reading before it). */
  momentum: 'rising' | 'falling' | 'steady'
  state: SignalState
  outside: 'above' | 'below' | null
  deviating: boolean
  /** Timestamp of the first reading in the current unbroken deviation. */
  startedAt?: number
}

export interface Quality {
  readingCount: number
  /** Share of configured signal values actually present over the last 10 readings (0–1). Null with no readings. */
  coverage: number | null
  gaps: { name: string; missing: number; of: number }[]
  /** Days the latest reading is overdue against the asset's schedule; 0 when on schedule. Null if not applicable (paused / no readings). */
  staleDays: number | null
  sufficiency: Analysis['dataSufficiency'] | 'No readings'
  level: 'High' | 'Moderate' | 'Low' | 'Insufficient'
  /** 0–1, null when there is too little data to say anything meaningful. */
  score: number | null
  reasons: string[]
}

export interface AssetInsight {
  asset: OrgAsset
  system: string
  analysis?: Analysis
  health: Health
  readingCount: number
  latestAt?: number
  signals: SignalInsight[]
  primary?: SignalInsight
  /** Name shown as the asset's primary signal: the most significant deviating signal, otherwise its first configured one. */
  primaryName: string
  trend: TrendDir
  supporting: SignalInsight[]
  durationDays: number
  startedAt?: number
  quality: Quality
  confidence: number
  score: number
  summary: string
}

export interface ChangeEvt { id: string; at: number; assetId: string; assetName: string; text: string; kind: 'deviation' | 'worsened' | 'easing' | 'recovered' | 'change' | 'investigation' | 'maintenance' }

export interface SystemInsight { name: string; assets: AssetInsight[]; health: Health; counts: Record<Health, number> }
export interface FacilityStatus { label: 'Operational' | 'Attention needed' | 'Critical condition' | 'Awaiting readings'; tone: 'success' | 'warning' | 'error' | 'neutral'; detail: string }
export interface Insights {
  list: AssetInsight[]
  byAsset: Map<string, AssetInsight>
  systems: SystemInsight[]
  attention: AssetInsight[]
  events: ChangeEvt[]
  status: FacilityStatus
  lastUpdated?: number
}
export interface Snapshot { assets: OrgAsset[]; readings: Reading[]; analyses: Record<string, Analysis>; investigations: OrgInvestigation[]; maintenance: MaintenanceRecord[] }

export const UNASSIGNED = 'Unassigned'
export const systemOf = (a: Pick<OrgAsset, 'system'>) => a.system?.trim() || UNASSIGNED

const fmtNum = (n: number) => (Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100))
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "today", "1 day ago", "3 days ago": for a timestamp relative to `now`. */
export function agoLabel(t: number, now: number): string {
  const d = Math.floor((now - t) / DAY)
  return d <= 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`
}

/* ---------------------------------------------------------------- signals */

export function signalInsight(cfg: SignalConfig, rs: Reading[], intervalDays?: number): SignalInsight {
  const pts = seriesOf(rs, cfg.name), a = assessSignal(cfg, pts, intervalDays)
  const out: SignalInsight = { ...cfg, count: pts.length, trend: 'unknown', momentum: 'steady', state: 'No data', outside: null, deviating: false }
  const n = pts.length
  if (!n) return out
  const last = pts[n - 1], band = bandOf(cfg)
  out.latest = last.v; out.at = last.at
  out.outside = a.outside
  if (a.shift !== undefined) {
    out.baseline = a.baseline; out.changePct = a.changePct; out.shift = a.shift
    out.trend = a.shift >= TREND_SHIFT ? 'increasing' : a.shift <= -TREND_SHIFT ? 'decreasing' : 'stable'
    const step = (last.v - pts[n - 2].v) / band
    out.momentum = step > 0.01 ? 'rising' : step < -0.01 ? 'falling' : 'steady'
  }
  const sh = out.shift ?? 0
  out.deviating = !!out.outside || Math.abs(sh) >= DEVIATION_SHIFT
  out.state = out.outside === 'above' ? (a.excursion > SEVERE_EXCURSION ? 'Anomalous' : 'Elevated') : out.outside === 'below' ? (a.excursion > SEVERE_EXCURSION ? 'Very low' : 'Low') : sh >= DEVIATION_SHIFT ? 'Rising' : sh <= -DEVIATION_SHIFT ? 'Falling' : 'Normal'
  if (out.deviating) {
    const dir = out.outside ?? (sh > 0 ? 'above' : 'below'), base = out.baseline
    const dev = (v: number) => (dir === 'above' ? v > cfg.hi : v < cfg.lo) || (base !== undefined && (dir === 'above' ? v > base : v < base) && Math.abs(v - base) / band >= DEVIATION_SHIFT)
    let i = n - 1
    while (i > 0 && dev(pts[i - 1].v)) i--
    out.startedAt = pts[i].at
  }
  return out
}

/** Short stat for lists: "Up 18%", "Down 12%", or the signal's state ("Normal", "Elevated"…). Only for signals that have readings. */
export function signalStat(s: SignalInsight): { text: string; tone: 'warning' | 'error' | 'neutral'; dir: 'up' | 'down' | null } {
  const ch = s.changePct
  if (ch !== undefined && Math.abs(ch) >= 5) return { text: `${ch > 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(ch))}%`, tone: s.state === 'Anomalous' || s.state === 'Very low' ? 'error' : s.deviating ? 'warning' : 'neutral', dir: ch > 0 ? 'up' : 'down' }
  return { text: s.state, tone: s.outside ? (s.state === 'Anomalous' || s.state === 'Very low' ? 'error' : 'warning') : 'neutral', dir: null }
}

/* ---------------------------------------------------------------- quality */

function qualityOf(asset: OrgAsset, an: Analysis | undefined, rs: Reading[], now: number): Quality {
  const n = rs.length, sufficiency = n ? (an?.dataSufficiency ?? (n < 3 ? 'Insufficient history' : n < 8 ? 'Limited history' : 'Established baseline')) : 'No readings'
  if (!n) return { readingCount: 0, coverage: null, gaps: [], staleDays: null, sufficiency, level: 'Insufficient', score: null, reasons: ['No readings have been recorded yet.'] }
  const win = rs.slice(-10), expected = win.length * asset.signals.length
  const gaps = asset.signals.map(s => ({ name: s.name, missing: win.filter(r => r.values[s.name] == null).length, of: win.length })).filter(g => g.missing > 0)
  const coverage = expected ? 1 - gaps.reduce((a, g) => a + g.missing, 0) / expected : null
  const last = rs[n - 1].at, interval = Math.max(1, asset.intervalDays) * DAY
  const staleDays = asset.lifecycle !== 'Active' ? null : Math.max(0, Math.floor((now - last - interval) / DAY))
  const reasons: string[] = []
  for (const g of gaps.slice(0, 3)) reasons.push(`${g.name} is missing from ${g.missing} of the last ${g.of} readings.`)
  if (staleDays && staleDays >= 1) reasons.push(`The latest reading is ${plural(staleDays, 'day')} past its scheduled interval.`)
  if (n < 3) return { readingCount: n, coverage, gaps, staleDays, sufficiency, level: 'Insufficient', score: null, reasons: [`Only ${plural(n, 'reading')} recorded; trend and quality checks start at 3.`, ...reasons] }
  const recency = staleDays === null || staleDays < 1 ? 1 : staleDays <= asset.intervalDays ? 0.5 : 0
  const score = Math.round((0.5 * (coverage ?? 1) + 0.3 * recency + 0.2 * Math.min(1, n / 8)) * 100) / 100
  if (n < 8) reasons.push(`History is still short (${n} readings); baselines firm up after 8.`)
  return { readingCount: n, coverage, gaps, staleDays, sufficiency, level: score >= 0.8 ? 'High' : score >= 0.55 ? 'Moderate' : 'Low', score, reasons }
}

/* ------------------------------------------------------------ explanation */

const REC: Partial<Record<Condition, string>> = { Critical: 'Prompt review recommended.', 'High risk': 'Prompt review recommended.', 'Maintenance recommended': 'Maintenance may be required.', 'Investigation recommended': 'Investigation recommended.', Monitor: 'Keep monitoring.' }

/** The explanation, plus where the reading itself is out of date: the condition is stored from the latest reading and says nothing about its age. */
function explain(an: Analysis | undefined, p: SignalInsight | undefined, supporting: SignalInsight[], durationDays: number, staleDays: number | null): string {
  const text = explainCore(an, p, supporting, durationDays)
  return an && staleDays && staleDays >= 1 ? `${text} The latest reading is ${plural(staleDays, 'day')} past its scheduled interval, so this reflects that reading.` : text
}
function explainCore(an: Analysis | undefined, p: SignalInsight | undefined, supporting: SignalInsight[], durationDays: number): string {
  if (!an) return 'No analysis yet. Record readings to begin.'
  if (!p || p.latest === undefined) return an.findings[0] ?? 'No readings yet.'
  const u = p.unit ? ` ${p.unit}` : '', ch = p.changePct, big = ch !== undefined && Math.abs(ch) >= 5
  const dirWord = (p.outside ?? ((ch ?? 0) > 0 ? 'above' : 'below')) as 'above' | 'below'
  // dirWord is the abnormal direction (the range breach, if any). The baseline comparison has its own: the two can be opposite.
  const baseWord = (p.shift ?? 0) > 0 ? 'above' : 'below'
  if (!p.deviating) {
    // The analysis may have flagged an in-range trend toward a limit; keep its own wording, which is hedged.
    return an.status === 'Normal' ? `${p.name} is ${fmtNum(p.latest)}${u}, within its expected range (${p.lo}–${p.hi}${u}). Behavior is consistent with its recent pattern.` : `${an.findings[0]} ${REC[an.status] ?? ''}`.trim()
  }
  let s = big ? `${p.name} is ${Math.round(Math.abs(ch!))}% ${baseWord} its baseline` : `${p.name} is ${fmtNum(p.latest)}${u}, ${p.outside ? `${dirWord} its expected range` : `${baseWord} its baseline but within its expected range (${p.lo}–${p.hi}${u})`}`
  if (big && p.outside) s += `, ${p.outside} its expected range (${p.lo}–${p.hi}${u})`
  s += p.momentum === 'rising' && dirWord === 'above' ? ' and still rising.' : p.momentum === 'falling' && dirWord === 'below' ? ' and still falling.' : p.momentum === 'falling' && dirWord === 'above' ? ', though the latest reading is easing.' : p.momentum === 'rising' && dirWord === 'below' ? ', though the latest reading is recovering.' : '.'
  if (durationDays >= 1 && p.startedAt) s += ` It has differed from its pattern for ${plural(Math.floor(durationDays), 'day')}.`
  const also = supporting.filter(x => x.latest !== undefined).slice(0, 2).map(x => `${x.name}${x.changePct !== undefined && Math.abs(x.changePct) >= 5 ? ` (${x.changePct > 0 ? 'up' : 'down'} ${Math.round(Math.abs(x.changePct))}%)` : ''}`)
  if (also.length) s += ` ${also.join(' and ')} ${also.length > 1 ? 'are' : 'is'} also moving.`
  return `${s} ${REC[an.status] ?? ''}`.trim()
}

const SIGNIFICANCE: [RegExp, string][] = [
  [/vibration/i, 'Rising vibration in rotating equipment is commonly associated with bearing wear, misalignment, imbalance or looseness. Left alone it tends to accelerate damage to seals, couplings and the driven machine.'],
  [/temp/i, 'Sustained high temperature shortens lubricant and insulation life and can point to cooling problems, friction or overload.'],
  [/pressure/i, 'Pressure moving out of its operating band can indicate blockage, leakage, cavitation or a failing valve or seal, and it affects downstream process stability.'],
  [/flow/i, 'A change in flow can indicate fouling, blockage or wear, and reduces the capacity the system was designed to deliver.'],
  [/current/i, 'Rising current means the machine is working harder for the same output, which can reflect mechanical drag, a degrading bearing or an electrical fault.'],
  [/voltage/i, 'Voltage outside its range stresses windings and electronics and can trip protection devices.'],
  [/response|position|stroke/i, 'A slower or drifting response can mean added friction or actuator and air-supply problems, so the valve may not act as quickly as the process needs.'],
  [/speed|rpm/i, 'Speed drifting from its normal band affects output and can signal control, load or mechanical issues.'],
]
const IMPACT: Record<OrgAsset['criticality'], string> = { Low: 'limited', Medium: 'moderate', High: 'significant', Critical: 'severe' }

export interface WhyItMatters { rows: [string, string][]; significance?: string; interpretation?: string; nextStep: string }
export function whyItMatters(i: AssetInsight, maintenance: MaintenanceRecord[], now = Date.now()): WhyItMatters {
  const p = i.primary, an = i.analysis, rows: [string, string][] = []
  if (!an || !i.readingCount) return { rows, nextStep: 'Record readings so Sentry can establish how this asset normally behaves.' }
  if (p?.latest !== undefined) {
    rows.push(['Primary signal', p.name])
    rows.push(['Change vs baseline', p.changePct === undefined ? 'Needs 3 readings' : `${p.changePct > 0 ? '+' : ''}${Math.round(p.changePct)}%`])
    rows.push(['Duration', i.startedAt ? (i.durationDays >= 1 ? plural(Math.floor(i.durationDays), 'day') : 'Since the latest reading') : 'No deviation'])
    rows.push(['Expected range', p.outside ? `${p.lo}–${p.hi} ${p.unit} (currently ${p.outside})` : `${p.lo}–${p.hi} ${p.unit} (within)`])
  }
  const sup = i.supporting.map(s => `${s.name}${s.changePct !== undefined && Math.abs(s.changePct) >= 5 ? ` ${s.changePct > 0 ? '+' : ''}${Math.round(s.changePct)}%` : ''}`)
  rows.push(['Supporting signals', sup.join(', ') || 'None'])
  rows.push(['Criticality', `${i.asset.criticality}: ${IMPACT[i.asset.criticality]} operational impact if unavailable`])
  const recent = [...maintenance].filter(m => m.assetId === i.asset.id && m.status === 'Completed').sort((x, y) => y.at - x.at)[0]
  if (recent) rows.push(['Last completed work', `${recent.title}, ${agoLabel(recent.at, now)}`])
  const significance = i.health === 'normal' || i.health === 'unknown' ? undefined : SIGNIFICANCE.find(([re]) => re.test(p?.name ?? ''))?.[1] ?? 'A sustained departure from the expected operating pattern is worth understanding early, while it is still inexpensive to investigate.'
  const proj = an.findings.find(f => /rate of change/.test(f))
  const interpretation = i.health === 'normal' ? undefined : `Behavior differs from the readings Sentry has seen so far for this asset and warrants inspection. This is not a failure determination.${proj && i.health === 'monitor' ? ` ${proj}` : ''}`
  return { rows, significance, interpretation, nextStep: an.recommendedAction }
}

/* ---------------------------------------------------------------- events */

export function eventsFor(asset: OrgAsset, rs: Reading[]): ChangeEvt[] {
  const out: ChangeEvt[] = []
  for (const sg of asset.signals) {
    const band = sg.hi - sg.lo || 1, u = sg.unit ? ` ${sg.unit}` : ''
    const dist = (v: number) => (v > sg.hi ? (v - sg.hi) / band : v < sg.lo ? (sg.lo - v) / band : 0)
    let prev: Reading | undefined
    for (const r of rs) {
      const v = r.values[sg.name]
      if (v == null) continue
      const p = prev?.values[sg.name]
      prev = r
      if (p == null) continue
      const add = (kind: ChangeEvt['kind'], text: string) => out.push({ id: `${r.id}|${sg.name}|${kind}`, at: r.at, assetId: asset.id, assetName: asset.name, text, kind })
      const outV = dist(v) > 0, outP = dist(p) > 0
      if (!outP && outV) add('deviation', `${sg.name} moved ${v > sg.hi ? 'above' : 'below'} its expected range (${fmtNum(v)}${u}).`)
      else if (outP && outV) { const d = dist(v) - dist(p); if (d > 0.05) add('worsened', `${sg.name} deviation increased (${fmtNum(p)} → ${fmtNum(v)}${u}).`); else if (d < -0.05) add('easing', `${sg.name} deviation eased (${fmtNum(p)} → ${fmtNum(v)}${u}).`) }
      else if (outP && !outV) add('recovered', `${sg.name} returned within its expected range (${fmtNum(v)}${u}).`)
      else if (p !== 0 && Math.abs((v - p) / p) >= 0.08) add('change', `${sg.name} ${v > p ? 'rose' : 'fell'} ${Math.round(Math.abs((v - p) / p) * 100)}% since the previous reading.`)
    }
  }
  return out
}

/* --------------------------------------------------------------- building */

export function buildAssetInsight(asset: OrgAsset, an: Analysis | undefined, rs: Reading[], now = Date.now()): AssetInsight {
  const signals = asset.signals.map(s => signalInsight(s, rs, asset.intervalDays))
  // Ranked by band share, not by percent of the value, so signals on different scales compare fairly.
  const dev = signals.filter(s => s.deviating).sort((x, y) => (y.outside ? 1000 : 0) + Math.abs(y.shift ?? 0) - ((x.outside ? 1000 : 0) + Math.abs(x.shift ?? 0)))
  const flagged = new Set(an?.supportingSignals ?? [])
  // When the analysis flagged a signal that is not (yet) deviating, e.g. one projected toward a limit, that is the one to show.
  const primary = dev[0] ?? signals.find(s => s.count > 0 && flagged.has(s.name)) ?? signals.find(s => s.count > 0) ?? signals[0]
  const supporting = signals.filter(s => s !== primary && (s.deviating || flagged.has(s.name)) && s.count > 0)
  const health: Health = !rs.length && (!an || an.status === 'Normal') ? 'unknown' : healthOf(an?.status)
  const startedAt = primary?.deviating ? primary.startedAt : undefined
  const last = rs[rs.length - 1], durationDays = startedAt && last ? Math.max(0, (last.at - startedAt) / DAY) : 0
  const quality = qualityOf(asset, an, rs, now)
  // Review priority is scaled by how complete the readings are, never by how old they are: stale data is a reason to
  // re-read the asset (and is said so in the summary), not a reason to rank a flagged asset lower.
  const reliability = rs.length < 3 ? 0.5 : (0.5 * (quality.coverage ?? 1) + 0.2 * Math.min(1, rs.length / 8)) / 0.7, confidence = Math.round((0.6 + 0.4 * reliability) * 100) / 100
  const sev = !an || !rs.length ? 0 : ({ Critical: 4, 'High risk': 3.2, 'Maintenance recommended': 2.4, 'Investigation recommended': 1.6, Monitor: 0.6, Normal: 0 } as Record<Condition, number>)[an.status]
  const rate = primary?.deviating ? (Math.min(Math.abs(primary.shift ?? 0), 0.5) / 0.5) * 2 : 0, dur = (Math.min(durationDays, 14) / 14) * 1.5, sup = Math.min(supporting.length, 3) * 0.5
  const score = Math.round((sev + rate + dur + sup) * confidence * 100) / 100
  return { asset, system: systemOf(asset), analysis: an, health, readingCount: rs.length, latestAt: last?.at, signals, primary, primaryName: primary?.name ?? '', trend: primary?.trend ?? 'unknown', supporting, durationDays, startedAt, quality, confidence, score, summary: explain(an, primary, supporting, durationDays, rs.length ? quality.staleDays : null) }
}

export function buildInsights(ws: Snapshot, now = Date.now()): Insights {
  const by = new Map<string, Reading[]>()
  for (const r of ws.readings) { const l = by.get(r.assetId); if (l) l.push(r); else by.set(r.assetId, [r]) }
  for (const l of by.values()) l.sort((a, b) => a.at - b.at)
  const list = ws.assets.map(a => buildAssetInsight(a, ws.analyses[a.id], by.get(a.id) ?? [], now))
  const byAsset = new Map(list.map(i => [i.asset.id, i]))
  const groups = new Map<string, AssetInsight[]>()
  for (const i of list) { const g = groups.get(i.system); if (g) g.push(i); else groups.set(i.system, [i]) }
  const systems: SystemInsight[] = [...groups].map(([name, assets]) => {
    const counts = { normal: 0, monitor: 0, investigate: 0, critical: 0, unknown: 0 } as Record<Health, number>
    for (const a of assets) counts[a.health]++
    // Assets still waiting for data do not pull a system's status down, but a system with no data at all says so.
    return { name, assets, counts, health: worst(assets.map(a => a.health)) }
  }).sort((a, b) => (a.name === UNASSIGNED ? 1 : b.name === UNASSIGNED ? -1 : a.name.localeCompare(b.name)))
  const attention = list.filter(i => i.analysis && i.analysis.status !== 'Normal').sort((a, b) => b.score - a.score || HEALTH_RANK[b.health] - HEALTH_RANK[a.health] || a.asset.id.localeCompare(b.asset.id))
  const events: ChangeEvt[] = []
  for (const i of list) events.push(...eventsFor(i.asset, by.get(i.asset.id) ?? []))
  const name = new Map(ws.assets.map(a => [a.id, a.name]))
  for (const inv of ws.investigations) events.push({ id: `inv|${inv.id}`, at: inv.startedAt, assetId: inv.assetId, assetName: name.get(inv.assetId) ?? '', text: `Investigation opened: ${inv.title}.`, kind: 'investigation' })
  for (const m of ws.maintenance) events.push({ id: `mnt|${m.id}`, at: m.at, assetId: m.assetId, assetName: name.get(m.assetId) ?? '', text: `Maintenance recorded: ${m.title}.`, kind: 'maintenance' })
  events.sort((a, b) => b.at - a.at || a.assetId.localeCompare(b.assetId))
  const stamps = [...ws.readings.map(r => r.at), ...Object.values(ws.analyses).map(a => a.analyzedAt), ...ws.maintenance.map(m => m.at), ...ws.investigations.flatMap(i => [i.startedAt, ...i.notes.map(n => n.at)])]
  const lastUpdated = stamps.length ? stamps.reduce((a, b) => (b > a ? b : a), 0) : undefined
  return { list, byAsset, systems, attention, events, status: facilityStatus(list), lastUpdated }
}

/** Derived from asset conditions, never assumed. With nothing analyzed it says so rather than claiming "Operational". */
export function facilityStatus(list: AssetInsight[]): FacilityStatus {
  const c = { critical: 0, investigate: 0, monitor: 0, normal: 0, unknown: 0 } as Record<Health, number>
  for (const i of list) c[i.health]++
  const known = list.length - c.unknown
  if (!known) return { label: 'Awaiting readings', tone: 'neutral', detail: 'Status is established once readings are recorded.' }
  if (c.critical) return { label: 'Critical condition', tone: 'error', detail: `${plural(c.critical, 'asset')} at high risk or critical.` }
  if (c.investigate) return { label: 'Attention needed', tone: 'warning', detail: `${plural(c.investigate, 'asset')} recommended for investigation or maintenance.` }
  return { label: 'Operational', tone: 'success', detail: `All ${plural(known, 'analyzed asset')} within expected patterns${c.monitor ? ` (${c.monitor} on watch)` : ''}.` }
}

/* --------------------------------------------------------------- compare */

export const sharedSignals = (a: AssetInsight, b: AssetInsight) => a.signals.filter(s => s.count > 0 && b.signals.some(t => t.name === s.name && t.count > 0)).map(s => s.name)
/** Candidates for comparison: assets with readings that share at least one signal; same type and system first. */
export function comparisonPeers(i: AssetInsight, all: AssetInsight[]): AssetInsight[] {
  const rank = (x: AssetInsight) => (x.asset.type === i.asset.type ? 0 : 2) + (x.system === i.system ? 0 : 1)
  return all.filter(x => x.asset.id !== i.asset.id && x.readingCount > 0 && sharedSignals(i, x).length > 0).sort((a, b) => rank(a) - rank(b) || a.asset.id.localeCompare(b.asset.id)).slice(0, 12)
}

/* ---------------------------------------------------------------- search */

export interface SearchHit { kind: 'asset' | 'system' | 'investigation'; key: string; to: string; title: string; sub: string; health?: Health }
export function searchWorkspace(ins: Insights, investigations: OrgInvestigation[], query: string): SearchHit[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const all = (hay: string) => terms.every(t => hay.includes(t))
  const assets = ins.list.filter(i => {
    const a = i.asset
    return all([a.id, a.name, i.system, a.type, a.location, a.manufacturer, a.model, a.serial, a.criticality, a.lifecycle, i.primaryName, i.analysis?.status ?? '', HEALTH_LABEL[i.health], ...a.signals.map(s => s.name), i.summary].join(' ').toLowerCase())
  }).sort((a, b) => Number(b.asset.id.toLowerCase().startsWith(terms[0])) - Number(a.asset.id.toLowerCase().startsWith(terms[0])) || HEALTH_RANK[b.health] - HEALTH_RANK[a.health] || a.asset.id.localeCompare(b.asset.id)).slice(0, 6)
  const systems = ins.systems.filter(s => all(`${s.name} system`.toLowerCase())).slice(0, 2)
  const invs = investigations.filter(v => all(`${v.assetId} ${v.title} ${v.status} investigation`.toLowerCase())).slice(0, 3)
  return [
    ...assets.map<SearchHit>(i => ({ kind: 'asset', key: `a|${i.asset.id}`, to: `/assets/${i.asset.id}`, title: i.asset.id, sub: `${i.asset.name} · ${i.system}`, health: i.health })),
    ...systems.map<SearchHit>(s => ({ kind: 'system', key: `s|${s.name}`, to: `/assets?system=${encodeURIComponent(s.name)}`, title: s.name, sub: `System · ${plural(s.assets.length, 'asset')}`, health: s.health })),
    ...invs.map<SearchHit>(v => ({ kind: 'investigation', key: `i|${v.id}`, to: `/investigations/${v.assetId}`, title: `${v.assetId} investigation`, sub: `${v.title} · ${v.status}` })),
  ]
}

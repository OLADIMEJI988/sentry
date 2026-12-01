import { describe, expect, it } from 'vitest'
import { analyzeAsset } from './analysis/analyze'
import { buildInsights, comparisonPeers, facilityStatus, searchWorkspace, signalInsight, UNASSIGNED, whyItMatters, type Snapshot } from './analysis/insights'
import type { OrgAsset, Reading } from './types'

const DAY = 864e5, NOW = Date.UTC(2026, 10, 3, 12)
const asset = (id: string, extra: Partial<OrgAsset> = {}): OrgAsset => ({ id, name: `Asset ${id}`, type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: 'Cooling', criticality: 'Medium', lifecycle: 'Active', intervalDays: 1, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }, { name: 'Temperature', unit: '°C', lo: 10, hi: 75 }], ...extra })
/** One reading per day ending at NOW, oldest first. */
const series = (id: string, vib: number[], temp?: number[]): Reading[] => vib.map((v, i) => ({ id: `${id}-${i}`, assetId: id, at: NOW - (vib.length - 1 - i) * DAY, values: { Vibration: v, ...(temp ? { Temperature: temp[i] } : {}) } }))
async function snap(assets: OrgAsset[], readings: Reading[]): Promise<Snapshot> {
  const analyses = Object.fromEntries(await Promise.all(assets.filter(a => readings.some(r => r.assetId === a.id)).map(async a => [a.id, await analyzeAsset(a, readings, NOW)] as const)))
  return { assets, readings, analyses, investigations: [], maintenance: [] }
}

describe('signal insight', () => {
  const cfg = { name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }
  it('reports no trend until there are three readings', () => {
    expect(signalInsight(cfg, []).state).toBe('No data')
    const s = signalInsight(cfg, series('A', [5, 5.2]))
    expect(s.trend).toBe('unknown'); expect(s.changePct).toBeUndefined()
  })
  it('measures change against the earlier baseline and detects when the deviation began', () => {
    const s = signalInsight(cfg, series('A', [5, 5, 5, 5, 5, 5, 5.9, 6.6, 7.4]))
    expect(s.trend).toBe('increasing'); expect(s.changePct).toBeGreaterThan(30); expect(s.outside).toBe('above'); expect(s.momentum).toBe('rising')
    expect(s.startedAt).toBe(NOW - 2 * DAY) // first reading that is both unusual and in the same direction
  })
  it('calls a flat in-range series stable and normal', () => {
    const s = signalInsight(cfg, series('A', [5, 5.05, 4.98, 5.02, 5.01]))
    expect(s.trend).toBe('stable'); expect(s.state).toBe('Normal'); expect(s.deviating).toBe(false)
  })
  it('detects a decreasing signal', () => {
    const s = signalInsight({ name: 'Pressure', unit: 'bar', lo: 4, hi: 8 }, series('A', [6, 6, 6, 5, 4.5]).map(r => ({ ...r, values: { Pressure: r.values.Vibration } })))
    expect(s.trend).toBe('decreasing'); expect(s.state).toBe('Falling')
  })
})

describe('asset and facility insights', () => {
  it('ranks attention by score using real severity, rate and duration, and never invents signals', async () => {
    const A = asset('A'), B = asset('B'), C = asset('C', { system: '' }), D = asset('D')
    const readings = [...series('A', [5, 5, 5, 5, 5, 5, 5.5, 6.3, 7.4], [60, 60, 60, 60, 60, 60, 60, 60, 60]), ...series('B', [5, 5.1, 5.2, 5, 5.1, 5.6, 6.2, 6.4]), ...series('C', [5, 5, 5, 5, 5.01]), ...series('D', [5])].map(r => r)
    const ws = await snap([A, B, C, D], readings), ins = buildInsights(ws, NOW)
    expect(ins.attention.map(i => i.asset.id)[0]).toBe('A')
    const a = ins.byAsset.get('A')!
    expect(a.score).toBeGreaterThan(ins.byAsset.get('B')!.score)
    expect(a.score).toBeGreaterThan(0); expect(a.primaryName).toBe('Vibration'); expect(a.trend).toBe('increasing')
    expect(a.summary).toMatch(/Vibration is \d+% above its baseline.*still rising/)
    expect(a.signals.find(s => s.name === 'Temperature')!.state).toBe('Normal')
    expect(ins.byAsset.get('C')!.trend).toBe('stable'); expect(ins.byAsset.get('C')!.score).toBe(0)
    expect(ins.byAsset.get('D')!.health).toBe('normal'); expect(ins.byAsset.get('D')!.trend).toBe('unknown')
    // an asset with no readings is "awaiting data", not stable
    expect((await buildInsightsFor([asset('E')])).byAsset.get('E')!.health).toBe('unknown')
  })
  it('groups systems from the data, keeps unassigned assets, and rolls up the worst status', async () => {
    const assets = [asset('A', { system: 'Cooling' }), asset('B', { system: 'Cooling' }), asset('C', { system: '' }), asset('D', { system: 'Power' })]
    const readings = [...series('A', [5, 5, 5, 5, 5]), ...series('B', [5, 5, 5, 5, 8]), ...series('D', [5, 5, 5, 5, 5])]
    const ins = buildInsights(await snap(assets, readings), NOW)
    expect(ins.systems.map(s => [s.name, s.assets.length, s.health])).toEqual([['Cooling', 2, 'investigate'], ['Power', 1, 'normal'], [UNASSIGNED, 1, 'unknown']])
  })
  it('derives facility status from conditions rather than assuming Operational', async () => {
    expect(facilityStatus([]).label).toBe('Awaiting readings')
    const ok = buildInsights(await snap([asset('A')], series('A', [5, 5, 5, 5])), NOW)
    expect(ok.status.label).toBe('Operational')
    const bad = buildInsights(await snap([asset('A', { criticality: 'Critical' })], series('A', [5, 5, 5, 14])), NOW)
    expect(['Critical condition', 'Attention needed']).toContain(bad.status.label)
    expect(bad.status.label).not.toBe('Operational')
  })
  it('lastUpdated is the newest recorded activity', async () => {
    const ins = buildInsights(await snap([asset('A')], series('A', [5, 5, 5])), NOW)
    expect(ins.lastUpdated).toBe(NOW)
    expect(buildInsights({ assets: [asset('A')], readings: [], analyses: {}, investigations: [], maintenance: [] }, NOW).lastUpdated).toBeUndefined()
  })
  it('produces change events from consecutive readings and from workspace records', async () => {
    const A = asset('A'), ws = await snap([A], series('A', [5, 5.1, 5.2, 7, 7.9]))
    ws.investigations = [{ id: 'i1', assetId: 'A', title: 'Vibration', status: 'Acknowledged', startedAt: NOW - 1000, notes: [] }]
    const texts = buildInsights(ws, NOW).events.map(e => e.text)
    expect(texts.some(t => /Vibration moved above its expected range/.test(t))).toBe(true)
    expect(texts.some(t => /Vibration deviation increased/.test(t))).toBe(true)
    expect(texts.some(t => /Investigation opened/.test(t))).toBe(true)
  })
})

describe('sensor quality', () => {
  it('reports missing values and refuses to score when history is too short', async () => {
    const A = asset('A'), rs = series('A', [5, 5, 5, 5, 5], [60, 60, 60, 60, 60])
    delete rs[1].values.Temperature; delete rs[3].values.Temperature
    const q = buildInsights(await snap([A], rs), NOW).byAsset.get('A')!.quality
    expect(q.gaps).toEqual([{ name: 'Temperature', missing: 2, of: 5 }]); expect(q.coverage).toBeCloseTo(0.8)
    const short = buildInsights(await snap([A], series('A', [5, 5])), NOW).byAsset.get('A')!.quality
    expect(short.level).toBe('Insufficient'); expect(short.score).toBeNull()
  })
  it('flags stale readings as low quality', async () => {
    const A = asset('A'), old = series('A', [5, 5, 5, 5, 5]).map(r => ({ ...r, at: r.at - 60 * DAY }))
    const q = buildInsights(await snap([A], old), NOW).byAsset.get('A')!.quality
    expect(q.staleDays).toBeGreaterThan(30); expect(q.reasons.join(' ')).toMatch(/past its scheduled interval/)
  })
})

describe('why it matters, comparison and search', () => {
  it('stays grounded: no interpretation for a normal asset, hedged interpretation otherwise', async () => {
    const ins = buildInsights(await snap([asset('A'), asset('B')], [...series('A', [5, 5, 5, 5]), ...series('B', [5, 5, 5, 8.2])]), NOW)
    expect(whyItMatters(ins.byAsset.get('A')!, [], NOW).interpretation).toBeUndefined()
    const w = whyItMatters(ins.byAsset.get('B')!, [], NOW)
    expect(w.interpretation).toMatch(/not a failure determination/); expect(w.significance).toMatch(/vibration/i)
  })
  it('compares only assets that share signals and have readings', async () => {
    const V = asset('V', { type: 'Valve', signals: [{ name: 'Response time', unit: 's', lo: 0, hi: 2 }] })
    const ins = buildInsights(await snap([asset('A'), asset('B'), asset('C', { system: 'Other' }), V], [...series('A', [5, 5, 5]), ...series('B', [5, 5, 5]), ...series('C', [5, 5, 5])]), NOW)
    expect(comparisonPeers(ins.byAsset.get('A')!, ins.list).map(i => i.asset.id)).toEqual(['B', 'C'])
    expect(comparisonPeers(ins.byAsset.get('V')!, ins.list)).toEqual([])
  })
  it('searches assets, systems and investigations across the workspace', async () => {
    const ws = await snap([asset('P-204', { location: 'Bay 2', manufacturer: 'Grundfos' }), asset('M-1', { system: 'Turbine' })], series('P-204', [5, 5, 5, 8]))
    ws.investigations = [{ id: 'i1', assetId: 'P-204', title: 'Vibration trend', status: 'Detected', startedAt: NOW, notes: [] }]
    const ins = buildInsights(ws, NOW)
    expect(searchWorkspace(ins, ws.investigations, 'grundfos').map(h => h.title)).toEqual(['P-204'])
    expect(searchWorkspace(ins, ws.investigations, 'turbine').map(h => h.kind)).toEqual(['asset', 'system'])
    expect(searchWorkspace(ins, ws.investigations, 'detected').map(h => h.kind)).toEqual(['investigation'])
    expect(searchWorkspace(ins, ws.investigations, 'zzz')).toEqual([])
  })
})

async function buildInsightsFor(assets: OrgAsset[]) { return buildInsights({ assets, readings: [], analyses: {}, investigations: [], maintenance: [] }, NOW) }

describe('one reading of a signal across both layers', () => {
  const cfg = { name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }
  it('judges trend and deviation against the operating band, not as a percent of the value', () => {
    const volts = [400, 400, 400, 404].map((v, i): Reading => ({ id: `A-${i}`, assetId: 'A', at: NOW - (3 - i) * DAY, values: { Voltage: v } }))
    const v = signalInsight({ name: 'Voltage', unit: 'V', lo: 380, hi: 420 }, volts)
    expect(v.changePct).toBe(1); expect(v.shift).toBeCloseTo(0.1); expect(v.deviating).toBe(true); expect(v.state).toBe('Rising')
  })
  it('does not let an earlier excursion become the baseline', () => {
    const s = signalInsight(cfg, series('A', [12, 12, 5, 5, 5, 5, 5, 5, 5.1]))
    expect(s.baseline).toBe(5); expect(s.trend).toBe('stable'); expect(s.deviating).toBe(false)
  })
  it('uses both prior readings as the baseline at three readings instead of a single one', () => {
    const s = signalInsight(cfg, series('A', [5, 5.6, 5.3]))
    expect(s.baseline).toBeCloseTo(5.3); expect(s.changePct).toBe(0)
  })
  it('ignores values that are not numbers', () => {
    const rs = series('A', [5, 5, 5, 5]); rs[2].values.Vibration = NaN
    expect(signalInsight(cfg, rs).count).toBe(3)
  })
  it('a falling signal is flagged by the analysis and shown as falling, so the two layers agree', async () => {
    const A = asset('A', { signals: [{ name: 'Temperature', unit: '°C', lo: 10, hi: 75 }] })
    const rs = [70, 60, 50, 40, 30].map((t, i) => ({ id: `A-${i}`, assetId: 'A', at: NOW - (4 - i) * DAY, values: { Temperature: t } }))
    const ins = buildInsights(await snap([A], rs), NOW).byAsset.get('A')!
    expect(ins.analysis!.status).not.toBe('Normal'); expect(ins.health).not.toBe('normal')
    expect(ins.primary!.state).toBe('Falling'); expect(ins.summary).toMatch(/below its baseline and still falling.*Keep monitoring/)
  })
  it('shows the signal the analysis projected toward a limit as primary when nothing else deviates', async () => {
    const A = asset('A', { intervalDays: 3, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }, { name: 'Pressure', unit: 'bar', lo: 4.5, hi: 5.5 }] })
    const rs: Reading[] = [5.5, 5.7, 5.8, 5.9].map((v, i) => ({ id: `A-${i}`, assetId: 'A', at: NOW - (3 - i) * DAY, values: { Vibration: v, Pressure: 5 } }))
    const ins = buildInsights(await snap([A], rs), NOW).byAsset.get('A')!
    expect(ins.analysis!.supportingSignals).toEqual(['Vibration']); expect(ins.primaryName).toBe('Vibration')
  })
})

describe('stale readings', () => {
  it('say so in the summary, but are not ranked lower than the same readings seen fresh', async () => {
    const A = asset('A', { criticality: 'Critical' }), rs = series('A', [5, 5, 5, 5, 5, 5, 5, 5, 12])
    const ws = await snap([A], rs), fresh = buildInsights(ws, NOW).byAsset.get('A')!, stale = buildInsights(ws, NOW + 40 * DAY).byAsset.get('A')!
    expect(stale.score).toBe(fresh.score)
    expect(stale.summary).toMatch(/past its scheduled interval, so this reflects that reading/)
    expect(fresh.summary).not.toMatch(/past its scheduled interval/)
  })
  it('still lowers priority for missing values, which are a measurement gap rather than elapsed time', async () => {
    const A = asset('A'), full = series('A', [5, 5, 5, 5, 5, 5, 5, 5, 8], [60, 60, 60, 60, 60, 60, 60, 60, 60]), gappy = full.map((r, i) => (i % 2 ? { ...r, values: { Vibration: r.values.Vibration } } : r))
    expect(buildInsights(await snap([A], gappy), NOW).byAsset.get('A')!.confidence).toBeLessThan(buildInsights(await snap([A], full), NOW).byAsset.get('A')!.confidence)
  })
})

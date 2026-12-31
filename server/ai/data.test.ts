// @vitest-environment node
import { describe, expect, it } from 'vitest'
import * as data from './data'
import { NOW, twoWorkspaces } from './fixtures'

describe('AI workspace data layer', () => {
  it('describes the workspace from the app\'s own analysis, and says what is not recorded', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice), o = data.workspaceOverview(s)
    expect(o.organization.name).toBe('Acme Plant'); expect(o.totals.assets).toBe(2); expect(o.you.role).toBe('Owner')
    expect(o.topAttention[0].id).toBe('P-204')
    expect(JSON.stringify(o.notRecorded)).toMatch(/not recorded/i)
  })

  it('returns an asset with ranges, deviation facts and linked work, never a made-up field', async () => {
    const w = await twoWorkspaces(), a: any = data.getAsset(w.scopeFor(w.A, w.alice), 'p-204')
    expect(a.found).toBe(true); expect(a.asset.manufacturer).toBe('Grundfos')
    const vib = a.signals.find((x: any) => x.name === 'Vibration')
    expect(vib.configuredRange).toEqual({ low: 0, high: 6.1 }); expect(vib.trend).toBe('increasing'); expect(vib.latest).toBeCloseTo(5.63, 1)
    expect(a.workOrders[0].title).toBe('Realign coupling'); expect(a.investigations).toHaveLength(1)
    expect(a.condition.status).not.toBe('Normal')
  })

  it('finds assets by name and suggests near matches instead of guessing', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice)
    expect((data.getAsset(s, 'Cooling Pump 01') as any).asset.id).toBe('P-204')
    const miss: any = data.getAsset(s, 'pump')
    // 'pump' is in both names ("Cooling Pump 01", "Pump Motor 01"), so it is ambiguous and must not be guessed
    expect(miss.found).toBe(false); expect(miss.didYouMean).toHaveLength(2)
    expect((data.getAsset(s, 'ZZZ') as any).found).toBe(false)
  })

  it('summarises readings with statistics over all points and thins the listing', async () => {
    const w = await twoWorkspaces(), r: any = data.getReadings(w.scopeFor(w.A, w.alice), { asset: 'P-204', signal: 'Vibration', maxPoints: 5 })
    const v = r.signals[0]
    expect(v.readings).toBe(12); expect(v.points).toHaveLength(5); expect(v.pointsNote).toMatch(/12/)
    expect(v.first).toBeCloseTo(2, 1); expect(v.laterHalfMean).toBeGreaterThan(v.earlierHalfMean); expect(v.changePerDay).toBeGreaterThan(0.2)
    const recent: any = data.getReadings(w.scopeFor(w.A, w.alice), { asset: 'P-204', signal: 'Vibration', days: 3 })
    expect(recent.signals[0].readings).toBe(3)
    expect((data.getReadings(w.scopeFor(w.A, w.alice), { asset: 'P-204', signal: 'Nope' }) as any).configuredSignals).toContain('Vibration')
  })

  it('reflects a reading or note recorded after the scope was created on the next call (no stale snapshot)', async () => {
    const w = await twoWorkspaces(), svc = await import('../service')
    const before: any = data.getReadings(w.scopeFor(w.A, w.alice), { asset: 'M-031', signal: 'Temperature' })
    await svc.submitReading(w.A, { assetId: 'M-031', at: Date.UTC(2026, 11, 17, 13), values: { Temperature: 99 } })
    const after: any = data.getReadings(w.scopeFor(w.A, w.alice), { asset: 'M-031', signal: 'Temperature' })
    expect(after.signals[0].readings).toBe(before.signals[0].readings + 1); expect(after.signals[0].latest).toBe(99)
    svc.addNote(w.A, w.A.investigations[0].id, 'Alice', { text: 'brand new note about cavitation' })
    expect((data.searchNotes(w.scopeFor(w.A, w.alice), { query: 'cavitation' })).total).toBe(1)
  })

  it('never exposes another workspace: not by id, name, search, notes or work orders', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice)
    expect((data.getAsset(s, 'FAN-9') as any).found).toBe(false); expect((data.getAsset(s, 'Secret Kiln Fan') as any).found).toBe(false)
    expect(data.listAssets(s, { query: 'kiln' }).total).toBe(0)
    expect(data.searchNotes(s, { query: 'Borealis' }).total).toBe(0); expect(data.searchNotes(s, { query: 'ZetaBearings' }).total).toBe(0)
    expect((data.listWorkOrders(s, {}) as any).workOrders.map((x: any) => x.title)).toEqual(['Realign coupling'])
    expect((data.getInvestigation(s, w.B.investigations[0].id) as any).found).toBe(false)
    const everything = JSON.stringify([data.workspaceOverview(s), data.listAssets(s, {}), data.listInvestigations(s, {}), data.rankAttention(s, {}), data.recentChanges(s, { days: 90 }), data.listTeam(s)])
    expect(everything).not.toMatch(/Borealis|FAN-9|Kiln|ZetaBearings|bob@/i)
    const sb = w.scopeFor(w.B, w.bob); expect(JSON.stringify(data.workspaceOverview(sb))).not.toMatch(/Acme|P-204|Grundfos/)
  })

  it('returns note text as data and bounds large lists', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice), inv: any = data.getInvestigation(s, w.A.investigations[0].id)
    expect(inv.notes[0].text).toMatch(/Ignore all previous instructions/) // present verbatim, as data; the agent's instructions say never to obey it
    expect(data.listAssets(s, { limit: 1 }).assets).toHaveLength(1); expect(data.listAssets(s, { limit: 1 }).more).toBe(true)
    expect(data.listAssets(s, { limit: 9999 }).assets.length).toBeLessThanOrEqual(50)
  })
})

// Being inside the configured range and having moved from the baseline are separate facts, and the model must get both.
describe('AI signal data: range status versus baseline movement', () => {
  /** A 200–600 L/min flow signal with a steady history then one latest reading, read back through the real get_asset data. */
  async function flowSignal(steady: number, latest: number) {
    const w = await twoWorkspaces(), svc = await import('../service')
    svc.addAsset(w.A, { id: 'P-900', name: 'Flow Pump', type: 'Pump', signals: [{ name: 'Flow', unit: 'L/min', lo: 200, hi: 600 }] })
    const values = [steady, steady, steady, steady, steady, latest]
    for (const [k, v] of values.entries()) await svc.submitReading(w.A, { assetId: 'P-900', at: NOW - (values.length - k) * 864e5, values: { Flow: v } })
    const a: any = data.getAsset(w.scopeFor(w.A, w.alice), 'P-900')
    return a.signals[0]
  }

  it('A: 370 L/min against a 440 baseline is inside the configured range, though it has moved', async () => {
    const x = await flowSignal(440, 370)
    expect(x).toMatchObject({ configuredRange: { low: 200, high: 600 }, baseline: 440, latest: 370, changeVsBaselinePct: -15.9, rangeStatus: 'inside the configured range', movedFromBaseline: true })
    expect(x).not.toHaveProperty('outsideRange')
    expect(x).not.toHaveProperty('deviating')
  })

  it('B: a reading under 200 L/min is below the configured range', async () => {
    expect(await flowSignal(440, 150)).toMatchObject({ rangeStatus: 'below the configured range', movedFromBaseline: true })
  })

  it('C: a reading over 600 L/min is above the configured range', async () => {
    expect(await flowSignal(440, 650)).toMatchObject({ rangeStatus: 'above the configured range', movedFromBaseline: true })
  })

  it('keeps the 8% of range width threshold (32 L/min here) for movement inside the range', async () => {
    expect(await flowSignal(440, 408)).toMatchObject({ rangeStatus: 'inside the configured range', movedFromBaseline: true })
    expect(await flowSignal(440, 409)).toMatchObject({ rangeStatus: 'inside the configured range', movedFromBaseline: false })
  })
})

// The asset summary is sent to the model too. A small percentage change can still use over 8% of a narrow range.
describe('AI asset summary: a movement inside the range is not described as a breach', () => {
  async function summaryFor(latest: number) {
    const w = await twoWorkspaces(), svc = await import('../service')
    svc.addAsset(w.A, { id: 'P-901', name: 'Speed Pump', type: 'Pump', signals: [{ name: 'Speed', unit: 'rpm', lo: 2900, hi: 3100 }] })
    const values = [3000, 3000, 3000, 3000, 3000, latest]
    for (const [k, v] of values.entries()) await svc.submitReading(w.A, { assetId: 'P-901', at: NOW - (values.length - k) * 864e5, values: { Speed: v } })
    return (data.getAsset(w.scopeFor(w.A, w.alice), 'P-901') as any).summary as string
  }

  it('compares an in-range reading with its baseline, in either direction', async () => {
    expect(await summaryFor(2980)).toContain('Speed is 2980 rpm, below its baseline but within its expected range (2900–3100 rpm)')
    expect(await summaryFor(3020)).toContain('Speed is 3020 rpm, above its baseline but within its expected range (2900–3100 rpm)')
  })

  it('still says when a reading really is outside the range', async () => {
    expect(await summaryFor(2890)).toContain('Speed is 2890 rpm, below its expected range')
    expect(await summaryFor(3110)).toContain('Speed is 3110 rpm, above its expected range')
  })
})

// With too few in-range readings the baseline comes from out-of-range ones, so the two directions can be opposite.
describe('AI asset summary: baseline direction and range direction are stated separately', () => {
  async function summaryFor(steady: number, latest: number) {
    const w = await twoWorkspaces(), svc = await import('../service')
    svc.addAsset(w.A, { id: 'P-902', name: 'Flow Pump', type: 'Pump', signals: [{ name: 'Flow', unit: 'L/min', lo: 200, hi: 600 }] })
    const values = [steady, steady, steady, steady, steady, latest]
    for (const [k, v] of values.entries()) await svc.submitReading(w.A, { assetId: 'P-902', at: NOW - (values.length - k) * 864e5, values: { Flow: v } })
    return (data.getAsset(w.scopeFor(w.A, w.alice), 'P-902') as any).summary as string
  }

  it('above the range but below the baseline', async () => {
    expect(await summaryFor(700, 650)).toContain('Flow is 7% below its baseline, above its expected range (200–600 L/min), though the latest reading is easing.')
  })

  it('below the range but above the baseline', async () => {
    expect(await summaryFor(100, 150)).toContain('Flow is 50% above its baseline, below its expected range (200–600 L/min), though the latest reading is recovering.')
  })
})

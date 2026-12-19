// @vitest-environment node
import { describe, expect, it } from 'vitest'
import * as data from './data'
import { twoWorkspaces } from './fixtures'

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

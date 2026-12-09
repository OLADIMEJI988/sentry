import { describe, expect, it } from 'vitest'
import { canonOf, contextFromDemoAsset, suggestChecks, type CheckContext, type CheckSignal } from './analysis/checks'
import { featuredAssets } from './data/assets'
import { eventsFor } from './data/maintenance'
import { NOW } from './data/telemetry'

const sig = (name: string, dir: CheckSignal['dir'], o: Partial<CheckSignal> = {}): CheckSignal => ({ name, canon: canonOf(name), dir, severity: dir === 'normal' ? 'none' : 'moderate', outside: dir !== 'normal', ...o })
const ctx = (type: string, name: string, signals: CheckSignal[], o: Partial<CheckContext> = {}): CheckContext => ({ type, name, signals, work: [], peers: [], dataIssues: [], ...o })
const titles = (c: CheckContext) => suggestChecks(c).checks.map(k => k.title)
const text = (c: CheckContext) => suggestChecks(c).checks.map(k => `${k.title} ${k.why}`).join('\n')

describe('suggested checks', () => {
  it('pump: high pressure with low flow points at the discharge side, not the suction side', () => {
    const c = ctx('Pump', 'Water Cooling Pump', [sig('Pressure', 'high', { latest: 9.4, lo: 4, hi: 8, unit: 'bar' }), sig('Flow', 'low', { latest: 150, lo: 200, hi: 600, unit: 'L/min' }), sig('Motor current', 'normal')])
    const t = titles(c)
    expect(t[0]).toMatch(/discharge line/i)
    expect(text(c)).toMatch(/high pressure with low flow/i)
    expect(t.join(' ')).not.toMatch(/prime/i)
  })
  it('pump: low flow with low pressure and low current points at suction / prime / impeller', () => {
    const c = ctx('Pump', 'Water Cooling Pump', [sig('Flow', 'low'), sig('Pressure', 'low'), sig('Motor current', 'low')])
    expect(text(c)).toMatch(/suction/i)
    expect(text(c)).toMatch(/prime/i)
    expect(text(c)).toMatch(/impeller/i)
  })
  it('the same pump gets different checks for different abnormal parameters', () => {
    const hiP = titles(ctx('Pump', 'Cooling Pump', [sig('Pressure', 'high')])).slice(0, 2)
    const hiV = titles(ctx('Pump', 'Cooling Pump', [sig('Vibration', 'high')])).slice(0, 2)
    expect(hiP).not.toEqual(hiV)
  })
  it('does not suggest an impeller for a positive-displacement pump', () => {
    expect(text(ctx('Pump', 'Metering Pump', [sig('Flow', 'low'), sig('Pressure', 'low')]))).not.toMatch(/impeller/i)
  })
  it('control valve with slow response: actuator, stem, positioner, stroke test; not generic readings review', () => {
    const c = ctx('Valve', 'Feedwater Control Valve', [sig('Response time', 'high', { changePct: 30 }), sig('Pressure', 'normal'), sig('Flow', 'normal')])
    const t = titles(c).join('\n')
    expect(t).toMatch(/actuator/i); expect(t).toMatch(/stem/i); expect(t).toMatch(/positioner/i); expect(t).toMatch(/stroke/i)
    expect(t).not.toMatch(/solenoid/i)
  })
  it('isolation valve gets solenoid/pilot rather than positioner', () => {
    const t = titles(ctx('Valve', 'Secondary Loop Isolation Valve', [sig('Response time', 'high')])).join('\n')
    expect(t).toMatch(/solenoid/i); expect(t).not.toMatch(/positioner/i)
  })
  it('motor: high temperature with normal current favours cooling over overload', () => {
    const cool = titles(ctx('Motor', 'Aux Motor', [sig('Temperature', 'high'), sig('Current', 'normal')]))
    const load = titles(ctx('Motor', 'Aux Motor', [sig('Temperature', 'high'), sig('Current', 'high')]))
    expect(cool[0]).toMatch(/cooling/i)
    expect(load[0]).toMatch(/loading|overload/i)
  })
  it('ties a check to recent maintenance and says whether the deviation began after it', () => {
    const c = ctx('Pump', 'Cooling Pump', [sig('Vibration', 'high')], { deviationDays: 14, work: [{ title: 'Bearing replacement', description: 'Drive-end bearing replaced', ageDays: 41 }] })
    expect(text(c)).toMatch(/began after this work/)
  })
  it('promotes instrument verification only when the abnormal parameter is uncorroborated', () => {
    expect(titles(ctx('Pump', 'P', [sig('Pressure', 'high'), sig('Flow', 'normal')])).join('\n')).toMatch(/Verify the pressure measurement/)
    expect(titles(ctx('Pump', 'P', [sig('Pressure', 'high'), sig('Flow', 'low')])).join('\n')).not.toMatch(/Verify the pressure measurement/)
  })
  it('generic checks never dominate and unknown equipment is qualified', () => {
    const r = suggestChecks(ctx('Crusher', 'Primary Crusher', [sig('Vibration', 'high')]))
    expect(r.checks.filter(k => k.tier === 'general').length).toBeLessThanOrEqual(2)
    expect(r.caveat).toMatch(/general/)
    const p = suggestChecks(ctx('Pump', 'P', [sig('Pressure', 'high'), sig('Flow', 'low')]))
    expect(p.checks.filter(k => k.tier !== 'general').length).toBeGreaterThan(p.checks.filter(k => k.tier === 'general').length)
  })
  it('no abnormal signal: no mechanism claims', () => {
    const r = suggestChecks(ctx('Pump', 'P', [sig('Pressure', 'normal')]))
    expect(r.checks.every(k => k.tier === 'general')).toBe(true)
  })
  it('demo assets produce distinct, asset-specific checks', () => {
    const run = (id: string) => { const a = featuredAssets.find(x => x.id === id)!; return suggestChecks(contextFromDemoAsset(a, eventsFor(id), NOW, featuredAssets)) }
    const [p, m, v] = ['P-204', 'M-031', 'V-112'].map(run)
    const ids = (r: typeof p) => new Set(r.checks.filter(k => k.tier === 'asset').map(k => k.id))
    for (const [a, b] of [[p, m], [p, v], [m, v]]) expect([...ids(a)].filter(i => ids(b).has(i))).toEqual([])
    expect(p.checks.map(k => k.title).join(' ')).toMatch(/Bearing replacement/)
    console.log(JSON.stringify({ 'P-204': p, 'M-031': m, 'V-112': v }, null, 1))
  })
})

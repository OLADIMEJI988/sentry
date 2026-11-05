import { describe, expect, it } from 'vitest'
import { assets, facilitySummary } from './data/assets'
import { getTelemetry, loadTelemetry, recoverStream, SIGNALS, type SignalName } from './data/telemetry'
describe('fleet', () => {
  it('derives the facility totals from the asset list', () => { expect(facilitySummary).toEqual({ monitored: 1248, normal: 1187, investigate: 43, critical: 18 }) })
  it('has unique asset ids', () => { expect(new Set(assets.map(a => a.id)).size).toBe(assets.length) })
  it('telemetry agrees with status for every fleet asset', () => {
    for (const a of assets.filter(x => x.background)) {
      const pts = getTelemetry(a.id, a.primarySignal as SignalName, 14), last = [...pts].reverse().find(p => p.v !== null)!
      if (a.status === 'normal') expect(pts.every(p => p.state === 'Normal'), a.id).toBe(true)
      else expect(last.state, a.id).not.toBe('Normal')
    }
    expect(SIGNALS.Vibration.hi).toBeGreaterThan(0)
  })
})
describe('simulated telemetry outage', () => {
  it('fails once for T-021 vibration, then recovers after retry', () => {
    expect(() => loadTelemetry('T-021', 'Vibration', 14)).toThrow()
    recoverStream('T-021'); expect(loadTelemetry('T-021', 'Vibration', 14).length).toBeGreaterThan(10)
  })
  it('does not affect other signals or assets', () => { expect(loadTelemetry('P-204', 'Vibration', 14).length).toBeGreaterThan(10) })
})

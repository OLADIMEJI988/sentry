import { describe, expect, it } from 'vitest'
import { getTelemetry, SIGNALS } from './data/telemetry'
const day = (pts: ReturnType<typeof getTelemetry>, from: number, to: number) => pts.filter(p => p.t >= pts[pts.length - 1].t - from * 864e5 && p.t < pts[pts.length - 1].t - to * 864e5)
describe('P-204 vibration', () => {
  const pts = getTelemetry('P-204', 'Vibration', 14)
  const vals = (a: number, b: number) => day(pts, a, b).map(p => p.v as number)
  it('starts stable inside the expected range', () => { expect(vals(14, 10).every(v => v >= SIGNALS.Vibration.lo && v <= SIGNALS.Vibration.hi)).toBe(true) })
  it('crosses the expected range, then becomes anomalous', () => {
    expect(pts.some(p => p.state === 'Deviation')).toBe(true)
    expect(day(pts, 3, 0).every(p => p.state === 'Anomaly')).toBe(true)
  })
  it('ends about 47% above baseline', () => {
    const last = pts[pts.length - 1].v as number
    expect(last / SIGNALS.Vibration.base - 1).toBeGreaterThan(0.42); expect(last / SIGNALS.Vibration.base - 1).toBeLessThan(0.52)
  })
  it('is deterministic', () => { expect(getTelemetry('P-204', 'Vibration', 14)).toEqual(pts) })
})
describe('other scenarios', () => {
  it('keeps P-203 vibration normal', () => { expect(getTelemetry('P-203', 'Vibration', 30).every(p => p.state === 'Normal')).toBe(true) })
  it('shows a small motor-current rise on P-204 only', () => {
    const c = getTelemetry('P-204', 'Motor current', 14); expect(c[c.length - 1].v as number / SIGNALS['Motor current'].base).toBeGreaterThan(1.06)
    expect(getTelemetry('P-205', 'Motor current', 14).every(p => p.state === 'Normal')).toBe(true)
  })
  it('leaves gaps in M-042 vibration', () => { expect(getTelemetry('M-042', 'Vibration', 14).filter(p => p.v === null).length).toBeGreaterThan(5) })
})

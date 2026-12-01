import { describe, expect, it } from 'vitest'
import { assessSignal, median, theilSen, type Point } from './analysis/signal'

const DAY = 864e5, cfg = { name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }
const pts = (vs: number[], gapDays = 1): Point[] => vs.map((v, i) => ({ at: i * gapDays * DAY, v }))

describe('signal assessment', () => {
  it('median and Theil-Sen slope are not swung by one outlier', () => {
    expect(median([1, 100, 2, 3])).toBe(2.5)
    expect(theilSen(pts([1, 2, 3, 4, 100, 6, 7]))).toBeCloseTo(1, 0)
    expect(theilSen(pts([5]))).toBeUndefined()
  })
  it('counts consecutive readings outside the range and when they began', () => {
    const a = assessSignal(cfg, pts([5, 7, 8, 9]))
    expect(a.consecutiveOutside).toBe(3); expect(a.outsideSince).toBe(1 * DAY); expect(a.outside).toBe('above'); expect(a.severe).toBe(false)
    expect(assessSignal(cfg, pts([5, 5, 5])).consecutiveOutside).toBe(0)
  })
  it('marks an excursion beyond half a band-width as severe, above or below', () => {
    expect(assessSignal(cfg, pts([5, 9.2])).severe).toBe(true)
    expect(assessSignal({ name: 'P', unit: '', lo: 4, hi: 8 }, pts([6, 1])).severe).toBe(true)
  })
  it('remembers an excursion that has just ended, for a few readings', () => {
    expect(assessSignal(cfg, pts([5, 5, 9, 5])).recovered).toBe(true)
    expect(assessSignal(cfg, pts([5, 5, 9, 5, 5, 5, 5])).recovered).toBe(false)
  })
  it('needs three readings for a baseline and an interval for a projection', () => {
    expect(assessSignal(cfg, pts([5, 5])).baseline).toBeUndefined()
    expect(assessSignal(cfg, pts([5.5, 5.7, 5.8, 5.9])).projection).toBeUndefined()
    expect(assessSignal(cfg, pts([5.5, 5.7, 5.8, 5.9]), 3).projection?.limit).toBe('upper')
  })
  it('projects toward the lower limit for a falling signal', () => {
    const a = assessSignal({ name: 'P', unit: 'bar', lo: 4.5, hi: 5.5 }, pts([5.4, 5.3, 5.2, 5.1, 5.0]), 3)
    expect(a.projection?.limit).toBe('lower'); expect(a.projection!.days).toBeCloseTo(5, 0)
  })
  it('does not project from an excursion that is ending: only the in-range run is fitted', () => {
    expect(assessSignal({ name: 'P', unit: 'bar', lo: 0, hi: 10 }, pts([30, 20, 9, 8, 7]), 1).projection).toBeUndefined()
  })
  it('falls back to a zero-width band without dividing by zero', () => {
    const a = assessSignal({ name: 'X', unit: '', lo: 5, hi: 5 }, pts([5, 5, 5, 6]))
    expect(Number.isFinite(a.excursion)).toBe(true); expect(a.outside).toBe('above')
  })
})

import type { Reading, SignalConfig } from '../types'

/**
 * Per-signal assessment shared by the condition engine (analyze.ts) and the presentation layer (insights.ts), so both
 * read a signal the same way: same baseline, same thresholds, same direction handling.
 *
 * Everything is deterministic and explainable. Distances and drifts are measured against the signal's own operating
 * band (hi - lo) rather than as a percentage of its value, so a 4 V move on a 380-420 V supply and a 0.4 mm/s move on
 * a 0-6.1 mm/s vibration range are judged by how much of their declared tolerance they use.
 */
export const DAY = 864e5

/** Prior readings (per signal) the baseline is drawn from. */
export const BASELINE_MAX = 20
/** A move of this share of the band, against baseline, is a visible trend. */
export const TREND_SHIFT = 0.05
/** A move of this share of the band, against baseline, is a deviation from the signal's pattern. */
export const DEVIATION_SHIFT = 0.08
/** Beyond a limit by more than this share of the band is a severe excursion. */
export const SEVERE_EXCURSION = 0.5
/** "Recent readings": how far back a just-ended excursion is still remembered. */
export const RECENT_READINGS = 3
/** Most recent in-range readings a rate of change is fitted over (and, in scheduled intervals, how far back they may reach). */
export const WINDOW_MAX = 8
/** A projection is only reported when the limit would be reached within this many scheduled intervals. */
export const HORIZON_INTERVALS = 4

export interface Point { at: number; v: number }

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const bandOf = (c: Pick<SignalConfig, 'lo' | 'hi'>) => c.hi - c.lo || 1

/** A signal's own readings, oldest first. Readings that don't carry the signal (or carry a non-number) are skipped. */
export const seriesOf = (rs: Reading[], name: string): Point[] =>
  rs.flatMap(r => { const v = r.values[name]; return typeof v === 'number' && Number.isFinite(v) ? [{ at: r.at, v }] : [] })

/** Median of the pairwise slopes (units per day): a rate of change that a single noisy reading cannot swing. */
export function theilSen(pts: Point[]): number | undefined {
  const slopes: number[] = []
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const dt = (pts[j].at - pts[i].at) / DAY; if (dt > 0) slopes.push((pts[j].v - pts[i].v) / dt) }
  return slopes.length ? median(slopes) : undefined
}

export interface Projection {
  /** The limit the signal is moving toward. */
  limit: 'upper' | 'lower'
  /** Days from the latest reading at the current rate of change. */
  days: number
}

export interface SignalAssessment {
  count: number
  latest?: number
  /** Timestamp of the signal's own latest value (earlier than the latest reading when the signal was not recorded in it). */
  at?: number
  /** Median of the older half of up to BASELINE_MAX prior in-range readings. Needs 3 readings. */
  baseline?: number
  /** Latest value versus baseline, in percent (percent of the band when the baseline is zero). */
  changePct?: number
  /** Latest value minus baseline, as a share of the band. Positive is up. */
  shift?: number
  outside: 'above' | 'below' | null
  /** How far beyond the nearest limit the latest value is, as a share of the band (0 when inside). */
  excursion: number
  severe: boolean
  /** Readings in a row, ending with the latest, that were outside the range. */
  consecutiveOutside: number
  outsideSince?: number
  /** Latest value is back inside the range, but one of the previous RECENT_READINGS readings was outside it. */
  recovered: boolean
  /** Number of those previous readings that were outside. */
  recoveredFrom: number
  /** Signed rate of change in units per day, fitted over the trailing in-range window. Needs 3 readings spanning a scheduled interval. */
  slopePerDay?: number
  projection?: Projection
}

/**
 * @param intervalDays scheduled days between readings. Without it no rate of change is fitted (baseline, excursions and
 * persistence do not depend on it).
 */
export function assessSignal(cfg: SignalConfig, pts: Point[], intervalDays?: number): SignalAssessment {
  const n = pts.length, out: SignalAssessment = { count: n, outside: null, excursion: 0, severe: false, consecutiveOutside: 0, recovered: false, recoveredFrom: 0 }
  if (!n) return out
  const band = bandOf(cfg), last = pts[n - 1]
  const dist = (v: number) => (v > cfg.hi ? (v - cfg.hi) / band : v < cfg.lo ? (cfg.lo - v) / band : 0)
  out.latest = last.v; out.at = last.at
  out.excursion = dist(last.v)
  out.outside = last.v > cfg.hi ? 'above' : last.v < cfg.lo ? 'below' : null
  out.severe = out.excursion > SEVERE_EXCURSION
  let k = 0
  while (k < n && dist(pts[n - 1 - k].v) > 0) k++
  out.consecutiveOutside = k
  if (k) out.outsideSince = pts[n - k].at
  else { out.recoveredFrom = pts.slice(-(RECENT_READINGS + 1), -1).filter(p => dist(p.v) > 0).length; out.recovered = out.recoveredFrom > 0 }

  if (n >= 3) {
    // The baseline is what the signal normally does: readings that were outside the range are left out so an earlier
    // excursion does not become the reference. With fewer than two in-range readings it falls back to all of them.
    const refs = pts.slice(-(BASELINE_MAX + 1), -1), calm = refs.filter(p => dist(p.v) === 0), pool = calm.length >= 2 ? calm : refs
    const older = pool.slice(0, Math.min(pool.length, Math.max(2, Math.ceil(pool.length / 2))))
    const base = median(older.map(p => p.v))
    out.baseline = base
    out.shift = (last.v - base) / band
    out.changePct = Math.round((base !== 0 ? ((last.v - base) / Math.abs(base)) * 100 : out.shift * 100) * 10) / 10
  }

  if (intervalDays && intervalDays > 0 && !out.outside && n >= 3) {
    const interval = intervalDays * DAY, floor = last.at - WINDOW_MAX * interval
    // Fit only the unbroken in-range run that ends at the latest reading: an excursion that has just ended is not a trend.
    let i = n - 1
    while (i > 0 && n - i < WINDOW_MAX && dist(pts[i - 1].v) === 0 && pts[i - 1].at >= floor) i--
    const win = pts.slice(i), span = last.at - win[0].at
    // A rate needs to have been observed over at least one scheduled interval: readings taken in a burst say nothing about it.
    if (win.length >= 3 && span >= interval) {
      const slope = theilSen(win)
      if (slope) {
        out.slopePerDay = slope
        const steps = win.slice(1).map((p, j) => Math.sign(p.v - win[j].v)), agree = steps.filter(s => s === Math.sign(slope)).length
        const sustained = agree >= Math.ceil((steps.length * 2) / 3) && (Math.abs(slope) * (span / DAY)) / band >= TREND_SHIFT
        if (sustained) {
          const limit = slope > 0 ? cfg.hi : cfg.lo, days = (limit - last.v) / slope
          if (days >= 0 && days <= HORIZON_INTERVALS * intervalDays) out.projection = { limit: slope > 0 ? 'upper' : 'lower', days }
        }
      }
    }
  }
  return out
}

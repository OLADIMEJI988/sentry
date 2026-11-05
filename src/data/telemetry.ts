import { assets } from './assets'
export const NOW = new Date(2026, 8, 30, 8, 42).getTime()
export const SIGNALS = {
  Vibration: { unit: 'mm/s', base: 5.4, lo: 4.7, hi: 6.1 },
  Temperature: { unit: '°C', base: 68, lo: 64, hi: 72 },
  Pressure: { unit: 'bar', base: 6.2, lo: 5.9, hi: 6.5 },
  'Motor current': { unit: 'A', base: 42, lo: 40, hi: 44 },
} as const
export type SignalName = keyof typeof SIGNALS
export type PointState = 'Normal' | 'Deviation' | 'Anomaly' | 'No data'
export interface TelemetryPoint { t: number; v: number | null; lo: number; hi: number; band: number; base: number; state: PointState; anom: number | null }
// [duration in days, total change, curve exponent]
const drifts: Record<string, Partial<Record<SignalName, [number, number, number]>>> = {
  'P-204': { Vibration: [14, 0.47, 1.4], 'Motor current': [4, 0.09, 1] },
  'M-031': { Temperature: [3, 0.18, 1] },
}
const byId = new Map(assets.map(a => [a.id, a]))
/** Non-normal fleet assets drift on their primary signal by the change recorded in their summary. */
function derivedDrift(id: string, signal: string): [number, number, number] | undefined {
  const a = byId.get(id), ch = a?.signals[0]?.change
  return a && a.status !== 'normal' && a.startedDaysAgo && ch && a.primarySignal === signal ? [Math.min(a.startedDaysAgo, 14), ch / 100, 1.4] : undefined
}
const noise = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5 }
export function getTelemetry(assetId: string, signal: SignalName, days: number): TelemetryPoint[] {
  const cfg = SIGNALS[signal], d = drifts[assetId]?.[signal] ?? derivedDrift(assetId, signal), k = assetId.charCodeAt(2) + signal.length
  const n = days * 6, out: TelemetryPoint[] = []
  for (let i = n; i >= 0; i--) {
    const ago = i / 6
    const ramp = d ? Math.pow(Math.max(0, Math.min(1, (d[0] - ago) / d[0])), d[2]) * d[1] : 0
    const gap = assetId === 'M-042' && signal === 'Vibration' && ((ago > 1.2 && ago < 3.5) || (ago > 6 && ago < 6.8))
    const v = gap ? null : +(cfg.base * (1 + ramp) + noise(i, k) * cfg.base * 0.03).toFixed(2)
    const state: PointState = v === null ? 'No data' : v > cfg.hi * 1.15 ? 'Anomaly' : v > cfg.hi ? 'Deviation' : 'Normal'
    out.push({ t: NOW - i * 4 * 3600e3, v, lo: cfg.lo, hi: cfg.hi, band: +(cfg.hi - cfg.lo).toFixed(2), base: cfg.base, state, anom: state === 'Anomaly' ? v : null })
  }
  return out
}

export class TelemetryUnavailableError extends Error {}
// Simulated flaky stream: T-021 vibration fails on first retrieval and recovers after a retry.
const recovered = new Set<string>()
export const recoverStream = (id: string) => recovered.add(id)
export function loadTelemetry(assetId: string, signal: SignalName, days: number): TelemetryPoint[] {
  if (assetId === 'T-021' && signal === 'Vibration' && !recovered.has(assetId)) throw new TelemetryUnavailableError('Stream not responding')
  return getTelemetry(assetId, signal, days)
}

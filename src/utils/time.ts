function parts(ts: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(ts)) if (p.type !== 'literal') o[p.type] = +p.value
  return o
}
const offset = (ts: number, tz: string) => { const p = parts(ts, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000 }
/**
 * Moves a timestamp to the preferred time ("HH:MM") on the same calendar day in the organization's timezone.
 * Unset or invalid time leaves it unchanged; an unset or invalid timezone falls back to the browser's local time.
 */
export function atTime(ts: number, hhmm?: string, tz?: string): number {
  if (!hhmm) return ts
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h)) return ts
  if (tz) {
    try {
      const p = parts(ts, tz), guess = Date.UTC(p.year, p.month - 1, p.day, h, m || 0)
      return guess - offset(guess - offset(guess, tz), tz) // second pass settles daylight-saving transitions
    } catch { /* invalid timezone: fall back to local time below */ }
  }
  const d = new Date(ts); d.setHours(h, m || 0, 0, 0); return d.getTime()
}

let displayTz: string | undefined
/** Set by the workspace provider so every displayed time uses the organization's timezone. */
export const setDisplayTimezone = (tz?: string) => { displayTz = tz }
export function isValidTimeZone(tz: string): boolean { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false } }
export const TIMEZONES: string[] = (() => { try { return Intl.supportedValuesOf('timeZone') } catch { return [] } })()
const fmt = (tz?: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz })
export function when(t: number): string { try { return fmt(displayTz).format(t) } catch { return fmt(undefined).format(t) } }
export const getDisplayTimezone = () => displayTz
const dfmt = (tz?: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: tz })
export function dayLabel(t: number): string { try { return dfmt(displayTz).format(t) } catch { return dfmt(undefined).format(t) } }
/** [start, next start) of the calendar day containing `now` in the organization's timezone. */
export function dayBounds(now: number): [number, number] {
  const start = atTime(now, '00:00', displayTz)
  return [start, atTime(start + 36 * 3600e3, '00:00', displayTz)] // +36h lands in the next local day even across DST changes
}
const cfmt = (tz?: string) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz })
/** "08:42" in the organization's timezone. */
export function clock(t: number): string { try { return cfmt(displayTz).format(t) } catch { return cfmt(undefined).format(t) } }
const kfmt = (tz?: string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz })
const dayKey = (t: number) => { try { return kfmt(displayTz).format(t) } catch { return kfmt(undefined).format(t) } }
/** True when both timestamps fall on the same calendar day in the organization's timezone. */
export const sameDay = (a: number, b: number) => dayKey(a) === dayKey(b)
/** "Today, 08:42" for today, otherwise "Oct 29, 14:20". */
export const stamp = (t: number, now = Date.now()) => (sameDay(t, now) ? `Today, ${clock(t)}` : when(t))

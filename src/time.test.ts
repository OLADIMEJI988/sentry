import { describe, expect, it } from 'vitest'
import { atTime } from './utils/time'
describe('atTime', () => {
  const t = new Date(2026, 8, 30, 15, 20, 45).getTime()
  it('moves to the preferred time on the same day', () => { const d = new Date(atTime(t, '09:05')); expect([d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([30, 9, 5, 0]) })
  it('leaves the timestamp unchanged when unset or invalid', () => { expect(atTime(t)).toBe(t); expect(atTime(t, '')).toBe(t); expect(atTime(t, 'abc')).toBe(t) })
})

describe('atTime with an organization timezone', () => {
  const Z = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi)
  it('uses the same calendar day in that timezone, not the UTC day', () => {
    expect(atTime(Z(2026, 9, 30, 15, 20), '09:00', 'UTC')).toBe(Z(2026, 9, 30, 9))
    expect(atTime(Z(2026, 9, 30, 1), '09:00', 'America/New_York')).toBe(Z(2026, 9, 29, 13)) // 21:00 EDT on the 29th
  })
  it('handles standard time, daylight time and the spring-forward day', () => {
    expect(atTime(Z(2026, 1, 15, 23, 30), '09:00', 'Europe/London')).toBe(Z(2026, 1, 15, 9))
    expect(atTime(Z(2026, 1, 15, 12), '09:00', 'America/New_York')).toBe(Z(2026, 1, 15, 14))
    expect(atTime(Z(2026, 3, 8, 15), '09:00', 'America/New_York')).toBe(Z(2026, 3, 8, 13))
  })
  it('falls back to local time for an invalid timezone', () => {
    const t = new Date(2026, 8, 30, 15, 20).getTime()
    expect(atTime(t, '09:00', 'Not/AZone')).toBe(atTime(t, '09:00'))
  })
})

import { isValidTimeZone, setDisplayTimezone, when } from './utils/time'
describe('display timezone', () => {
  const t = Date.UTC(2026, 8, 30, 9, 0)
  it('formats times in the organization timezone', () => {
    setDisplayTimezone('UTC'); expect(when(t)).toBe('Sep 30, 09:00')
    setDisplayTimezone('Asia/Tokyo'); expect(when(t)).toBe('Sep 30, 18:00')
    setDisplayTimezone(undefined)
  })
  it('does not throw for an invalid timezone', () => { setDisplayTimezone('Mars/Base'); expect(() => when(t)).not.toThrow(); setDisplayTimezone(undefined) })
  it('validates timezone names', () => { expect(isValidTimeZone('America/New_York')).toBe(true); expect(isValidTimeZone('Mars/Base')).toBe(false) })
})

import { dayBounds, dayLabel } from './utils/time'
import { dueState } from './app/workspace'
import type { OrgAsset } from './types'
describe('organization-day logic', () => {
  const asset = { id: 'P-1', name: 'P', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', signals: [], intervalDays: 3, createdAt: 0 } as OrgAsset
  const now = Date.UTC(2026, 8, 30, 16, 0) // 16:00 UTC = 01:00 on Oct 1 in Tokyo
  const at = Date.UTC(2026, 8, 30, 12, 0) // 12:00 UTC = 21:00 on Sep 30 in Tokyo
  it('decides Overdue vs Due today by the organization day, not the browser day', () => {
    setDisplayTimezone('Asia/Tokyo'); expect(dueState({ ...asset }, { nextReadingDue: at } as never, now).state).toBe('Overdue')
    setDisplayTimezone('UTC'); expect(dueState({ ...asset }, { nextReadingDue: at } as never, now).state).toBe('Due today')
    setDisplayTimezone(undefined)
  })
  it('computes day bounds across a daylight-saving change', () => {
    setDisplayTimezone('America/New_York'); const [s, e] = dayBounds(Date.UTC(2026, 2, 8, 15, 0))
    expect([s, e]).toEqual([Date.UTC(2026, 2, 8, 5, 0), Date.UTC(2026, 2, 9, 4, 0)]) // a 23-hour day
    setDisplayTimezone(undefined)
  })
  it('labels days in the organization timezone', () => {
    const t = Date.UTC(2026, 8, 30, 23, 0); setDisplayTimezone('UTC'); expect(dayLabel(t)).toBe('Sep 30'); setDisplayTimezone('Asia/Tokyo'); expect(dayLabel(t)).toBe('Oct 1'); setDisplayTimezone(undefined)
  })
})

import { useEffect, useMemo, useState } from 'react'
import { assets as demoAssets } from '../data/assets'
import { alerts as demoAlerts, type AlertState } from '../data/alerts'
import { seedOrders } from '../data/workOrders'
import type { Investigation } from '../types'
import { useStore } from './store'
import { deriveAlerts, dueState, useWorkspace, type State } from './workspace'

/** Sidebar count badges. Every number is derived from the same data (and the same rules) as the page it sits beside. */
export type NavTone = 'brand' | 'warning' | 'danger'
export interface NavCount { value: number; tone: NavTone; /** Screen-reader description, e.g. "3 overdue readings". */ label: string }
export type NavCounts = Partial<Record<'/assets' | '/readings' | '/investigations' | '/alerts' | '/maintenance', NavCount>>

const isClosed = (s: string) => s === 'Resolved' || s === 'Closed'
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Organization workspace (local mode and signed-in mode share this shape; signed-in is hydrated from the server). */
export function orgNavCounts(ws: Pick<State, 'assets' | 'analyses' | 'investigations' | 'maintenance' | 'readings' | 'org'>, now = Date.now()): NavCounts {
  const due = ws.assets.map(a => dueState(a, ws.analyses[a.id], now).state)
  const overdue = due.filter(s => s === 'Overdue').length, today = due.filter(s => s === 'Due today').length
  const alertCount = deriveAlerts(ws as State, now).filter(a => a.state === 'Active').length
  const inv = ws.investigations.filter(i => !isClosed(i.status)).length
  const maint = ws.maintenance.filter(m => m.status !== 'Completed').length
  return {
    '/assets': { value: ws.assets.length, tone: 'brand', label: plural(ws.assets.length, 'monitored asset') },
    // Overdue takes priority and is never added to "due today".
    '/readings': overdue > 0
      ? { value: overdue, tone: 'danger', label: plural(overdue, 'overdue reading') }
      : { value: today, tone: 'warning', label: `${plural(today, 'reading')} due today` },
    '/investigations': { value: inv, tone: 'brand', label: plural(inv, 'ongoing investigation') },
    '/alerts': { value: alertCount, tone: 'warning', label: plural(alertCount, 'active alert') },
    '/maintenance': { value: maint, tone: 'brand', label: plural(maint, 'incomplete maintenance item') },
  }
}

/** Demo workspace: static fleet and alerts plus the investigations held in the demo store. Mirrors Alerts.tsx and Maintenance.tsx. */
export function demoNavCounts(investigations: Investigation[]): NavCounts {
  const active = investigations.filter(i => !isClosed(i.status)).length
  const alertCount = demoAlerts.filter(a => {
    const inv = investigations.find(i => i.assetId === a.assetId)
    const state: AlertState = inv ? (isClosed(inv.status) ? 'Resolved' : 'Investigating') : a.state
    return state === 'Active'
  }).length
  const orders = investigations.flatMap(i => i.workOrders).length + seedOrders.filter(o => o.status !== 'Completed').length // created work orders are always 'Open'
  return {
    '/assets': { value: demoAssets.length, tone: 'brand', label: plural(demoAssets.length, 'monitored asset') },
    '/investigations': { value: active, tone: 'brand', label: plural(active, 'ongoing investigation') },
    '/alerts': { value: alertCount, tone: 'warning', label: plural(alertCount, 'active alert') },
    '/maintenance': { value: orders, tone: 'brand', label: plural(orders, 'incomplete maintenance item') },
  }
}

/** Re-render once a minute so "due today" / "overdue" stay right as the clock passes a reading's due time or midnight. */
function useMinuteClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])
  return now
}

/** Returns the counts for the active mode, or null while the workspace is still loading (no stale or placeholder numbers). */
export function useNavCounts(): NavCounts | null {
  const ws = useWorkspace(), { investigations } = useStore(), now = useMinuteClock(), demo = ws.mode === 'demo'
  return useMemo(() => {
    if (ws.loading) return null
    return demo ? demoNavCounts(investigations) : orgNavCounts(ws, now)
  }, [ws, demo, investigations, now])
}

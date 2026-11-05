import { createContext, useCallback, useEffect, useContext, useMemo, useState } from 'react'
import type { InvStatus, Investigation, WorkOrder } from '../types'
interface Store {
  investigations: Investigation[]
  open: (assetId: string, title: string) => void
  setStatus: (id: string, s: InvStatus) => void
  setTeam: (id: string, t: string) => void
  addNote: (id: string, text: string) => void
  addWorkOrder: (w: Omit<WorkOrder, 'id' | 'at'>) => WorkOrder
}
const seed = (assetId: string, title: string, status: InvStatus, team: string, started: string): Investigation => ({ assetId, title, status, team, started, notes: [], workOrders: [] })
const KEY = 'sentinel.investigations.v1'
const load = (): Investigation[] | null => { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null } catch { return null } }
const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)
const stamp = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [investigations, setInv] = useState<Investigation[]>(() => load() ?? [
    seed('P-204', 'Increasing vibration trend', 'Investigating', 'Maintenance Team A', 'Today, 08:42'),
    seed('M-031', 'Temperature anomaly', 'Action required', 'Maintenance Team B', 'Today, 06:58'),
    seed('V-112', 'Increasing response time', 'Detected', 'Unassigned', 'Today, 07:48'),
  ])
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(investigations)) } catch { /* storage unavailable */ } }, [investigations])
  const patch = useCallback((id: string, f: (i: Investigation) => Investigation) => setInv(l => l.map(i => (i.assetId === id ? f(i) : i))), [])
  const value = useMemo<Store>(() => ({
    investigations,
    open: (assetId, title) => setInv(l => (l.some(i => i.assetId === assetId) ? l : [...l, seed(assetId, title, 'Acknowledged', 'Unassigned', 'Today, ' + stamp().slice(-5))])),
    setStatus: (id, status) => patch(id, i => ({ ...i, status })),
    setTeam: (id, team) => patch(id, i => ({ ...i, team })),
    addNote: (id, text) => patch(id, i => ({ ...i, notes: [{ id: crypto.randomUUID(), author: 'Alex Morgan', at: stamp(), text }, ...i.notes] })),
    addWorkOrder: w => { const wo = { ...w, id: `WO-${1040 + Math.floor(Math.random() * 900)}`, at: stamp() }; patch(w.assetId, i => ({ ...i, workOrders: [wo, ...i.workOrders] })); return wo },
  }), [investigations, patch])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

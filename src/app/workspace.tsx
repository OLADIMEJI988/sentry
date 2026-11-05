import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { analyzeAsset } from '../analysis/analyze'
import { api, ApiError, getToken, setToken } from '../api/client'
import { atTime, dayBounds, dayLabel, setDisplayTimezone } from '../utils/time'
import type { Analysis, InvStatus, OrgUser, SignalConfig, Lifecycle, OrgInvestigation, MaintenanceRecord, MaintStatus, OrgAsset, Organization, Reading } from '../types'
export interface State { users: OrgUser[]; investigations: OrgInvestigation[]; mode: 'org' | 'demo'; org: Organization | null; assets: OrgAsset[]; readings: Reading[]; analyses: Record<string, Analysis>; maintenance: MaintenanceRecord[] }
export interface Membership { orgId: string; orgName: string; role: string }
export interface AccountUser { id: string; name: string; email: string }
type Extra = 'loading' | 'user' | 'remote' | 'memberships' | 'apiError' | 'clearError' | 'login' | 'register' | 'logout'
interface WS extends State {
  loading: boolean; user: AccountUser | null; remote: boolean; memberships: Membership[]; apiError: string; clearError: () => void
  login: (email: string, password: string) => Promise<boolean>; register: (name: string, email: string, password: string) => Promise<boolean>; logout: () => void
  addAssets: (list: Omit<OrgAsset, 'createdAt' | 'lifecycle'>[]) => void | Promise<void>
  createOrg: (o: Omit<Organization, 'id'>) => void
  addAsset: (a: Omit<OrgAsset, 'createdAt' | 'lifecycle'>) => void | Promise<void>
  submitReading: (assetId: string, values: Record<string, number>) => Promise<Analysis>
  importReadings: (rs: Reading[]) => Promise<Reading[]>
  orgs: { id: string; name: string }[]
  switchOrg: (id: string) => void
  newOrg: () => void
  updateOrg: (o: Organization) => void
  addUser: (name: string, role: string) => void
  updateSignals: (assetId: string, signals: SignalConfig[]) => Promise<void>
  openInvestigation: (assetId: string, title: string) => void | Promise<void>
  setInvStatus: (id: string, s: InvStatus) => void
  addInvNote: (id: string, text: string) => void
  addMaintenance: (assetId: string, title: string, extra?: Partial<MaintenanceRecord>) => void
  setMaintenanceStatus: (id: string, s: MaintStatus) => void
  setLifecycle: (id: string, l: Lifecycle) => void
  enterDemo: () => void; exitDemo: () => void; reset: () => void
}
const KEY = 'sentinel.ws.v2', EMPTY: State = { users: [], investigations: [], mode: 'org', org: null, assets: [], readings: [], analyses: {}, maintenance: [] }
const load = (): State => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return EMPTY } }
// Other organizations are stored as separate, complete workspaces so data never mixes between them.
const OTHERS = 'sentinel.ws.others'
const loadOthers = (): Record<string, State> => { try { return JSON.parse(localStorage.getItem(OTHERS) ?? '{}') } catch { return {} } }
const Ctx = createContext<WS>(null!)
export const useWorkspace = () => useContext(Ctx)
export type DueState = 'Overdue' | 'Due today' | 'Upcoming' | 'Paused'
export function dueState(a: OrgAsset, an?: Analysis, now = Date.now()): { state: DueState; at: number } {
  const at = an?.nextReadingDue ?? a.createdAt, [start, end] = dayBounds(now)
  if (a.lifecycle !== 'Active') return { state: 'Paused', at }
  return { state: at < start ? 'Overdue' : at < end ? 'Due today' : 'Upcoming', at }
}
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<State>(load), [others, setOthers] = useState<Record<string, State>>(loadOthers)
  setDisplayTimezone(st.org?.timezone) // idempotent; must be set before children render times
  // Signed in: the server is the source of truth. Signed out: local mode (data stays in this browser).
  const [token, setTokenState] = useState(getToken), [user, setUser] = useState<AccountUser | null>(null), [memberships, setMemberships] = useState<Membership[]>([]), [activeOrg, setActiveOrg] = useState<string | null>(null), [apiError, setApiError] = useState(''), [sessionTried, setSessionTried] = useState(false)
  const remote = !!token && !!user
  const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Request failed')
  const adopt = (w: Partial<State>) => setSt(s => ({ ...EMPTY, ...w, mode: s.mode === 'demo' ? 'demo' : 'org' }))
  async function loadOrg(id: string) { const out = await api<{ workspace: Partial<State> }>('GET', `/orgs/${id}`); adopt(out.workspace); setActiveOrg(id); try { localStorage.setItem('sentinel.activeOrg', id) } catch { /* ignore */ } }
  useEffect(() => {
    if (!token) return
    let live = true; setSessionTried(false)
    ;(async () => {
      try {
        const me = await api<{ user: AccountUser; memberships: Membership[] }>('GET', '/me'); if (!live) return
        setMemberships(me.memberships)
        const saved = localStorage.getItem('sentinel.activeOrg'), id = me.memberships.find(m => m.orgId === saved)?.orgId ?? me.memberships[0]?.orgId
        if (id) await loadOrg(id); else { setActiveOrg(null); setSt(s => ({ ...EMPTY, mode: s.mode })) }
        if (live) setUser(me.user) // set last, so signed-in mode starts only once the workspace is loaded
      } catch (e) { if (e instanceof ApiError && e.status === 401) { setToken(null); setTokenState(null); setUser(null) } else setApiError(errMsg(e)) } finally { if (live) setSessionTried(true) }
    })()
    return () => { live = false }
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  const authCall = async (path: string, body: object) => { try { const out = await api<{ token: string }>('POST', path, body); setToken(out.token); setTokenState(out.token); setApiError(''); return true } catch (e) { setApiError(errMsg(e)); return false } }
  const call = async <T extends object = object>(method: string, path: string, body?: unknown) => {
    try { const out = await api<{ workspace: Partial<State> } & T>(method, `/orgs/${activeOrg}${path}`, body); adopt(out.workspace); return out } catch (e) { setApiError(errMsg(e)); throw e }
  }
  const fire = (p: Promise<unknown>) => { p.catch(() => undefined) } // failures surface through the error banner
  const remoteActions = {
    orgs: memberships.filter(m => m.orgId !== activeOrg).map(m => ({ id: m.orgId, name: m.orgName })),
    createOrg: (o: Omit<Organization, 'id'>) => fire((async () => {
      try { const out = await api<{ orgId: string; orgName: string; workspace: Partial<State> }>('POST', '/orgs', o); adopt(out.workspace); setActiveOrg(out.orgId); setMemberships(m => [...m, { orgId: out.orgId, orgName: out.orgName, role: 'Owner' }]); try { localStorage.setItem('sentinel.activeOrg', out.orgId) } catch { /* ignore */ } }
      catch (e) { setApiError(errMsg(e)); throw e }
    })()),
    updateOrg: (o: Organization) => fire(call('PATCH', '', { name: o.name, industry: o.industry, location: o.location, timezone: o.timezone, readingTime: o.readingTime ?? '' }).then(out => setMemberships(m => m.map(x => (x.orgId === activeOrg ? { ...x, orgName: out.workspace.org?.name ?? x.orgName } : x))))),
    addUser: (email: string, role: string) => fire(call('POST', '/members', { email, role })),
    addAsset: async (a: object) => { await call('POST', '/assets', a) }, // rejects on failure so callers can stay on the page
    addAssets: async (list: object[]) => { try { const out = await call<{ errors: string[] }>('POST', '/assets/bulk', { assets: list }); if (out.errors.length) setApiError(`${out.errors.length} asset(s) were not added: ${out.errors[0]}`) } catch { /* banner shows it */ } },
    updateSignals: async (id: string, signals: SignalConfig[]) => { try { await call('PATCH', `/assets/${id}`, { signals }) } catch { /* banner shows it */ } },
    setLifecycle: (id: string, lifecycle: Lifecycle) => fire(call('PATCH', `/assets/${id}`, { lifecycle })),
    submitReading: async (assetId: string, values: Record<string, number>) => (await call<{ analysis: Analysis }>('POST', '/readings', { assetId, values })).analysis,
    importReadings: async (rs: Reading[]) => (await call<{ added: Reading[]; errors: string[] }>('POST', '/readings/import', { readings: rs.map(({ assetId, at, values }) => ({ assetId, at, values })) })).added,
    openInvestigation: async (assetId: string, title: string) => { await call('POST', '/investigations', { assetId, title }) },
    setInvStatus: (id: string, status: InvStatus) => fire(call('PATCH', `/investigations/${id}`, { status })),
    addInvNote: (id: string, text: string) => fire(call('POST', `/investigations/${id}/notes`, { text })),
    addMaintenance: (assetId: string, title: string, extra?: Partial<MaintenanceRecord>) => fire(call('POST', '/maintenance', { assetId, title, ...extra })),
    setMaintenanceStatus: (id: string, status: MaintStatus) => fire(call('PATCH', `/maintenance/${id}`, { status })),
    switchOrg: (id: string) => fire(loadOrg(id).catch(e => { setApiError(errMsg(e)); throw e })),
    newOrg: () => { setActiveOrg(null); setSt({ ...EMPTY }) },
    reset: () => fire((async () => { try { await api('DELETE', `/orgs/${activeOrg}`); setMemberships(m => m.filter(x => x.orgId !== activeOrg)); setActiveOrg(null); setSt({ ...EMPTY }) } catch (e) { setApiError(errMsg(e)); throw e } })()),
  }
  useEffect(() => { try { localStorage.setItem(OTHERS, JSON.stringify(others)) } catch { /* storage unavailable */ } }, [others])
  useEffect(() => { if (token) return; try { localStorage.setItem(KEY, JSON.stringify(st)) } catch { /* storage unavailable */ } }, [st, token])
  const tm = (a: Analysis): Analysis => ({ ...a, nextReadingDue: atTime(a.nextReadingDue, st.org?.readingTime, st.org?.timezone) })
  const value = useMemo<WS>(() => {
    const local: Omit<WS, Extra> = {
    ...st,
    createOrg: o => setSt(s => ({ ...s, org: { ...o, id: crypto.randomUUID() }, users: o.ownerName ? [{ id: crypto.randomUUID(), name: o.ownerName, role: 'Owner' }] : [] })),
    importReadings: async rs => {
      const seen = new Set(st.readings.map(r => `${r.assetId}|${r.at}`))
      const add = rs.filter(r => { const k = `${r.assetId}|${r.at}`; if (seen.has(k)) return false; seen.add(k); return true })
      if (!add.length) return add
      const all = [...st.readings, ...add], ids = [...new Set(add.map(r => r.assetId))]
      const entries = await Promise.all(ids.map(async id => [id, tm(await analyzeAsset(st.assets.find(a => a.id === id)!, all))] as const))
      setSt(s => ({ ...s, readings: [...s.readings, ...add], analyses: { ...s.analyses, ...Object.fromEntries(entries) } }))
      return add
    },
    orgs: Object.values(others).filter(o => o.org).map(o => ({ id: o.org!.id, name: o.org!.name })),
    switchOrg: id => { const target = others[id]; if (!target) return; const next = { ...others }; delete next[id]; if (st.org) next[st.org.id] = st; setOthers(next); setSt({ ...EMPTY, ...target, mode: 'org' }) },
    newOrg: () => { if (st.org) setOthers({ ...others, [st.org.id]: st }); setSt(EMPTY) },
    updateOrg: org => setSt(s => ({ ...s, org })),
    addUser: (name, role) => setSt(s => ({ ...s, users: [...s.users, { id: crypto.randomUUID(), name, role }] })),
    updateSignals: async (assetId, signals) => {
      const updated = { ...st.assets.find(a => a.id === assetId)!, signals }
      const an = st.readings.some(r => r.assetId === assetId) ? tm(await analyzeAsset(updated, st.readings)) : undefined
      setSt(s => ({ ...s, assets: s.assets.map(a => (a.id === assetId ? updated : a)), analyses: an ? { ...s.analyses, [assetId]: an } : s.analyses }))
    },
    addAsset: a => setSt(s => ({ ...s, assets: [...s.assets, { ...a, lifecycle: 'Active', createdAt: Date.now() }] })),
    submitReading: async (assetId, values) => {
      const asset = st.assets.find(a => a.id === assetId)!, reading: Reading = { id: crypto.randomUUID(), assetId, at: Date.now(), values }
      const analysis = tm(await analyzeAsset(asset, [...st.readings, reading]))
      setSt(s => ({ ...s, readings: [...s.readings, reading], analyses: { ...s.analyses, [assetId]: analysis } }))
      return analysis
    },
    setLifecycle: (id, lifecycle) => setSt(s => ({ ...s, assets: s.assets.map(a => (a.id === id ? { ...a, lifecycle } : a)) })),
    openInvestigation: (assetId, title) => setSt(s => (s.investigations.some(i => i.assetId === assetId && i.status !== 'Resolved' && i.status !== 'Closed') ? s : { ...s, investigations: [...s.investigations, { id: crypto.randomUUID(), assetId, title, status: 'Acknowledged', startedAt: Date.now(), notes: [] }] })),
    setInvStatus: (id, status) => setSt(s => ({ ...s, investigations: s.investigations.map(i => (i.id === id ? { ...i, status } : i)) })),
    addInvNote: (id, text) => setSt(s => ({ ...s, investigations: s.investigations.map(i => (i.id === id ? { ...i, notes: [{ id: crypto.randomUUID(), author: s.org?.ownerName || 'Team member', at: Date.now(), text }, ...i.notes] } : i)) })),
    addMaintenance: (assetId, title, extra) => setSt(s => ({ ...s, maintenance: [...s.maintenance, { id: crypto.randomUUID(), assetId, title, status: 'Scheduled', at: Date.now(), ...extra }] })),
    // In progress pauses readings; Completed resumes monitoring and makes a verification reading due now.
    setMaintenanceStatus: (id, status) => setSt(s => {
      const m = s.maintenance.find(x => x.id === id); if (!m) return s
      const an = s.analyses[m.assetId]
      return { ...s, maintenance: s.maintenance.map(x => (x.id === id ? { ...x, status } : x)),
        assets: s.assets.map(a => (a.id === m.assetId && (status === 'In progress' || status === 'Completed') ? { ...a, lifecycle: status === 'In progress' ? 'Under Maintenance' : 'Active' } : a)),
        analyses: status === 'Completed' && an ? { ...s.analyses, [m.assetId]: { ...an, nextReadingDue: Date.now() } } : s.analyses }
    }),
    addAssets: list => setSt(s => ({ ...s, assets: [...s.assets, ...list.map(a => ({ ...a, lifecycle: 'Active' as const, createdAt: Date.now() }))] })),
    enterDemo: () => setSt(s => ({ ...s, mode: 'demo' })), exitDemo: () => setSt(s => ({ ...s, mode: 'org' })), reset: () => setSt(EMPTY),
    }
    const extra = {
      loading: !!token && !sessionTried, user, remote, memberships, apiError, clearError: () => setApiError(''),
      login: (email: string, password: string) => authCall('/auth/login', { email, password }),
      register: (name: string, email: string, password: string) => authCall('/auth/register', { name, email, password }),
      logout: () => { setToken(null); setTokenState(null); setUser(null); setMemberships([]); setActiveOrg(null); setApiError(''); setSt(load()) },
    }
    return { ...local, ...(remote ? remoteActions : {}), ...extra } as WS
  }, [st, others, token, user, memberships, activeOrg, apiError]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export interface DerivedAlert {
  id: string; assetId: string; title: string; detail: string
  state: 'Active' | 'Investigating' | 'Resolved'; kind: 'condition' | 'reading' | 'resolved'
  /** When the alert's evidence is dated (last assessment, the reading due time, or when the investigation was opened). */
  at?: number; atLabel?: string; investigationId?: string
}
/**
 * Alerts are derived from analyses, the reading schedule and investigation records, never stored.
 * Active / Investigating alerts disappear when their cause does. Resolved alerts are the organization's resolved or closed
 * investigations: a record that something was raised and has since been dealt with.
 */
export function deriveAlerts(ws: State, now = Date.now()): DerivedAlert[] {
  const out: DerivedAlert[] = []
  for (const a of ws.assets) {
    const an = ws.analyses[a.id], open = ws.investigations.some(i => i.assetId === a.id && i.status !== 'Resolved' && i.status !== 'Closed')
    if (an && an.status !== 'Normal' && ws.readings.some(r => r.assetId === a.id)) out.push({ id: `c-${a.id}`, assetId: a.id, title: an.status, detail: an.findings[0], state: open ? 'Investigating' : 'Active', kind: 'condition', at: an.analyzedAt, atLabel: 'Last assessed' })
    const d = dueState(a, an, now)
    if (d.state === 'Overdue' || d.state === 'Due today') out.push({ id: `r-${a.id}`, assetId: a.id, title: d.state === 'Overdue' ? 'Reading overdue' : 'Reading due today', detail: `${a.signals.map(s => s.name).join(', ')} readings ${d.state === 'Overdue' ? 'were due ' + dayLabel(d.at) : 'are scheduled for today'}.`, state: 'Active', kind: 'reading', at: d.at, atLabel: 'Due' })
  }
  const assetIds = new Set(ws.assets.map(a => a.id))
  for (const inv of ws.investigations) {
    if ((inv.status !== 'Resolved' && inv.status !== 'Closed') || !assetIds.has(inv.assetId)) continue
    const an = ws.analyses[inv.assetId], normal = !an || an.status === 'Normal'
    out.push({ id: `v-${inv.id}`, assetId: inv.assetId, title: `${inv.title}: ${inv.status.toLowerCase()}`, detail: normal ? 'Latest readings are within expected ranges.' : `The investigation is ${inv.status.toLowerCase()}; the asset is currently assessed as ${an!.status}.`, state: 'Resolved', kind: 'resolved', at: inv.startedAt, atLabel: 'Investigation opened', investigationId: inv.id })
  }
  return out
}

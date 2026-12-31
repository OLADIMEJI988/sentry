import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { analyzeAsset } from '../analysis/analyze'
import { api, ApiError, getToken, setToken } from '../api/client'
import { GOOGLE_ERRORS, googleVerifier, readGoogleReturn } from '../api/google'
import { atTime, dayBounds, dayLabel, setDisplayTimezone } from '../utils/time'
import { useToast } from '../components/Toast'
import { can as roleCan, memberManageProblem, type Cap } from '../data/permissions'
import { DEFAULT_PLAN, downgradeBlockers, hasRoom, isPlanId, memberLimitMessage, orgLimitMessage, planOf, PLANS, type Plan, type PlanId } from '../data/plans'
import type { Analysis, InvStatus, OrgUser, SignalConfig, Lifecycle, OrgInvestigation, MaintenanceRecord, MaintStatus, OrgAsset, Organization, Reading } from '../types'
export interface State { users: OrgUser[]; investigations: OrgInvestigation[]; mode: 'org' | 'demo'; org: Organization | null; assets: OrgAsset[]; readings: Reading[]; analyses: Record<string, Analysis>; maintenance: MaintenanceRecord[]; /** Plan of this organization's owner, set by the server (signed in). Local mode uses the browser's own plan. */ orgPlan?: PlanId }
export interface Membership { orgId: string; orgName: string; role: string }
export interface AccountUser { id: string; name: string; email: string; /** Saved Google profile picture; only for accounts that have signed in with Google. */ picture?: string }
type Extra = 'plan' | 'planInfo' | 'usage' | 'canCreateOrg' | 'canAddMember' | 'setPlan' | 'loading' | 'switching' | 'user' | 'remote' | 'memberships' | 'role' | 'can' | 'clearError' | 'login' | 'register' | 'logout' | 'failedLogin' | 'passwordReset' | 'startPasswordReset' | 'cancelPasswordReset' | 'resetPassword' | 'changePassword' | 'googleLink' | 'linkGoogle' | 'cancelGoogleLink'
/** What the active plan allows and how much of it is used. Limits come from src/data/plans.ts. */
export interface Usage { organizations: number; members: number; /** Plan that governs members in the active organization (its owner's). */ memberPlan: Plan }
interface WS extends State {
  /** The account's plan (signed in) or this browser's plan (local mode). */
  plan: PlanId; planInfo: Plan; usage: Usage
  canCreateOrg: boolean; canAddMember: boolean
  /** Moves to another plan. Resolves to an error message when refused (for example usage that would not fit), or null on success. */
  setPlan: (id: PlanId) => Promise<string | null>
  loading: boolean; user: AccountUser | null; remote: boolean; memberships: Membership[]
  /** Signed in: another organization's workspace is being fetched after the person picked it. Pages show their loading skeleton for that wait. Never true for the background re-sync (focus), which keeps the current data on screen, nor in local mode (switching is instant there). */
  switching: boolean
  /** The signed-in member's role in the active organization. Local mode (no accounts) is always its Owner. */
  role: string
  /** Whether that role holds a capability. Same table the API enforces (src/data/permissions.ts); the API remains the authority. */
  can: (cap: Cap) => boolean
  /** Drops the sign-in failure state and its notification. */
  clearError: () => void
  /** Google sign-in found a password account under this email: the password is needed once to connect the two. */
  googleLink: { code: string; email: string } | null
  linkGoogle: (password: string) => Promise<boolean>; cancelGoogleLink: () => void
  login: (email: string, password: string) => Promise<boolean>; register: (name: string, email: string, password: string) => Promise<boolean>; logout: () => void
  /** Email of the last sign-in the server refused for its credentials (not a network failure), or null. While set, the sign-in error notice offers "Reset Password". */
  failedLogin: string | null
  /** The sign-in page's Reset Password form is showing (signed out). Holds the email to prefill. */
  passwordReset: { email: string } | null; startPasswordReset: () => void; cancelPasswordReset: () => void
  /** Signed out: sets a new password for the account. Resolves false (the reason is shown as a notification) when the server refuses. */
  resetPassword: (email: string, newPassword: string) => Promise<boolean>
  /** Signed in: changes the password after the server checks the current one. The server ends every session on success, this one included: the caller shows the notice and then calls logout. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: true } | { ok: false; status: number; message: string }>
  /** Signed in: calls an endpoint of the active organization and adopts the refreshed workspace the API returns. Notifies and re-syncs on failure. Undefined in local mode. */
  orgCall?: <T extends object = object>(method: string, path: string, body?: unknown) => Promise<{ workspace: Partial<State> } & T>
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
  /** Owner/Admin only (the API enforces it and the hierarchy rules in src/data/permissions.ts). Ends the person's membership of this organization only. Resolves true on success; a refusal is shown as a notification and resolves false. */
  removeUser: (id: string, expectedRole?: string) => Promise<boolean>
  /** Owner/Admin only. Moves a member to another role. `expectedRole` is the role the caller saw: the server refuses (409) if it changed meanwhile. Same resolve contract as removeUser. */
  setUserRole: (id: string, role: string, expectedRole?: string) => Promise<boolean>
  updateSignals: (assetId: string, signals: SignalConfig[]) => Promise<void>
  openInvestigation: (assetId: string, title: string) => void | Promise<void>
  setInvStatus: (id: string, s: InvStatus) => void
  addInvNote: (id: string, text: string) => void
  addMaintenance: (assetId: string, title: string, extra?: Partial<MaintenanceRecord>) => void
  setMaintenanceStatus: (id: string, s: MaintStatus) => void
  setLifecycle: (id: string, l: Lifecycle) => void
  enterDemo: () => void; exitDemo: () => void; reset: () => void
}
const LOGIN_TOAST = 'login-failed'
const PLAN_KEY = 'sentinel.plan'
const loadPlan = (): PlanId => { try { const v = localStorage.getItem(PLAN_KEY); return isPlanId(v) ? v : DEFAULT_PLAN } catch { return DEFAULT_PLAN } }
// Everyone in a workspace counts toward its limit, the owner included, even when no owner row was recorded (local mode makes it optional).
const peopleIn = (s: State) => (s.org ? s.users.length + (s.users.some(u => u.role === 'Owner') ? 0 : 1) : 0)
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
  const [token, setTokenState] = useState(getToken), [user, setUser] = useState<AccountUser | null>(null), [memberships, setMemberships] = useState<Membership[]>([]), [activeOrg, setActiveOrg] = useState<string | null>(null), [failedLogin, setFailedLogin] = useState<string | null>(null), [passwordReset, setPasswordReset] = useState<{ email: string } | null>(null), [resolvedToken, setResolvedToken] = useState<string | null>(null), [localPlan, setLocalPlan] = useState<PlanId>(loadPlan), [accountPlan, setAccountPlan] = useState<PlanId>(DEFAULT_PLAN)
  const [switching, setSwitching] = useState(false)
  // Back from Google: the address carries a one-time code (or a reason it failed). Handled once.
  const [googleReturn] = useState(readGoogleReturn), [googlePending, setGooglePending] = useState(() => !!googleReturn?.code), [googleLink, setGoogleLink] = useState<{ code: string; email: string } | null>(null), googleHandled = useRef(false)
  const remote = !!token && !!user
  const toast = useToast(), notifyError = (m: string) => { toast.error(m) }
  // The live role comes from the workspace snapshot (refreshed after every call and on focus), so a reassignment reaches this person's permissions without a sign-in.
  const myRole = remote ? (st.users.find(u => u.id === user?.id)?.role ?? memberships.find(m => m.orgId === activeOrg)?.role ?? '') : 'Owner'
  // Plan and usage. Signed in: organizations the account owns (invited-to organizations are not its own) on the server. Local mode: the ones in this browser.
  const plan = remote ? accountPlan : localPlan, planInfo = planOf(plan)
  const orgCount = remote ? memberships.filter(m => m.role === 'Owner').length : (st.org ? 1 : 0) + Object.values(others).filter(o => o.org).length
  const memberPlan = remote ? planOf(st.orgPlan ?? accountPlan) : planInfo, memberCount = remote ? st.users.length : peopleIn(st)
  const canCreateOrg = hasRoom(planInfo.limits.organizations, orgCount), canAddMember = hasRoom(memberPlan.limits.members, memberCount)
  const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Request failed')
  const adopt = (w: Partial<State>) => setSt(s => ({ ...EMPTY, ...w, mode: s.mode === 'demo' ? 'demo' : 'org' }))
  async function loadOrg(id: string) { const out = await api<{ workspace: Partial<State> }>('GET', `/orgs/${id}`); adopt(out.workspace); setActiveOrg(id); try { localStorage.setItem('sentinel.activeOrg', id) } catch { /* ignore */ } }
  useEffect(() => {
    if (!token) return
    let live = true
    ;(async () => {
      try {
        const me = await api<{ user: AccountUser; plan?: PlanId; memberships: Membership[] }>('GET', '/me'); if (!live) return
        setMemberships(me.memberships); setAccountPlan(planOf(me.plan).id)
        const saved = localStorage.getItem('sentinel.activeOrg'), id = me.memberships.find(m => m.orgId === saved)?.orgId ?? me.memberships[0]?.orgId
        if (id) await loadOrg(id); else { setActiveOrg(null); setSt(s => ({ ...EMPTY, mode: s.mode })) }
        if (live) setUser(me.user) // set last, so signed-in mode starts only once the workspace is loaded
      } catch (e) { if (e instanceof ApiError && e.status === 401) { setToken(null); setTokenState(null); setUser(null) } else notifyError(errMsg(e)) } finally { if (live) setResolvedToken(token) }
    })()
    return () => { live = false }
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  const startSession = (t: string) => { setToken(t); setTokenState(t); setFailedLogin(null); setGoogleLink(null); toast.dismiss(LOGIN_TOAST); setSt(s => (s.mode === 'demo' ? { ...s, mode: 'org' } : s)) }
  useEffect(() => {
    if (!googleReturn || googleHandled.current) return
    googleHandled.current = true
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search) // the one-time code does not stay in the address bar
    if (!googleReturn.code) { notifyError(GOOGLE_ERRORS[googleReturn.error ?? ''] ?? GOOGLE_ERRORS.failed); return }
    ;(async () => {
      try {
        const out = await api<{ token?: string; linkRequired?: boolean; email?: string }>('POST', '/auth/google/exchange', { code: googleReturn.code, verifier: googleVerifier() })
        if (out.token) startSession(out.token); else if (out.linkRequired) setGoogleLink({ code: googleReturn.code!, email: out.email ?? '' })
      } catch (e) { notifyError(errMsg(e)) } finally { setGooglePending(false) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const linkGoogle = async (password: string) => {
    if (!googleLink) return false
    try { startSession((await api<{ token: string }>('POST', '/auth/google/link', { code: googleLink.code, verifier: googleVerifier(), password })).token); return true }
    catch (e) {
      notifyError(errMsg(e))
      if (e instanceof ApiError && (e.status === 400 || e.status === 409)) setGoogleLink(null) // expired or taken: start again
      return false
    }
  }
  const authCall = async (path: string, body: object) => {
    try { const out = await api<{ token: string }>('POST', path, body); setToken(out.token); setTokenState(out.token); setFailedLogin(null); toast.dismiss(LOGIN_TOAST); return true }
    catch (e) {
      const msg = errMsg(e), email = String((body as { email?: string }).email ?? '').trim()
      if (path === '/auth/login' && e instanceof ApiError && e.status === 401) {
        // Action-required: stays until the user resets the password, signs in, or dismisses it.
        setFailedLogin(email)
        toast.show({ id: LOGIN_TOAST, tone: 'error', message: msg, action: { label: 'Reset Password', onClick: () => { setPasswordReset({ email }); setFailedLogin(null) } } })
      } else { setFailedLogin(null); toast.dismiss(LOGIN_TOAST); notifyError(msg) }
      return false
    }
  }
  // Re-reads who I am and the active workspace from the server. Picks up a role change or removal made by someone else: the new role applies at once, and a removed workspace drops out of the list.
  async function resync() {
    try {
      const me = await api<{ memberships: Membership[] }>('GET', '/me'); setMemberships(me.memberships)
      if (activeOrg && me.memberships.some(m => m.orgId === activeOrg)) await loadOrg(activeOrg)
      else if (activeOrg) { const next = me.memberships[0]?.orgId; if (next) await loadOrg(next); else { setActiveOrg(null); setSt(s => ({ ...EMPTY, mode: s.mode })) } }
    } catch { /* offline or signed out: the next call reports it */ }
  }
  const call = async <T extends object = object>(method: string, path: string, body?: unknown) => {
    try { const out = await api<{ workspace: Partial<State> } & T>(method, `/orgs/${activeOrg}${path}`, body); adopt(out.workspace); return out }
    catch (e) { notifyError(errMsg(e)); if (e instanceof ApiError && [403, 404, 409].includes(e.status)) void resync(); throw e } // permissions or membership changed under us: show the truth
  }
  useEffect(() => {
    if (!remote || !activeOrg) return
    const on = () => { if (document.visibilityState !== 'hidden') void resync() }
    window.addEventListener('focus', on); document.addEventListener('visibilitychange', on)
    return () => { window.removeEventListener('focus', on); document.removeEventListener('visibilitychange', on) }
  }, [remote, activeOrg]) // eslint-disable-line react-hooks/exhaustive-deps
  const fire = (p: Promise<unknown>) => { p.catch(() => undefined) } // failures surface as error notifications
  // Onboarding can rename the signed-in account: take the saved name from the workspace the server sent back.
  const adoptOwnName = (w: Partial<State>) => setUser(u => { const name = u && w.users?.find(x => x.id === u.id)?.name; return u && name ? { ...u, name } : u })
  const remoteActions = {
    orgCall: call,
    orgs: memberships.filter(m => m.orgId !== activeOrg).map(m => ({ id: m.orgId, name: m.orgName })),
    createOrg: (o: Omit<Organization, 'id'>) => fire((async () => {
      if (!canCreateOrg) { notifyError(orgLimitMessage(planInfo)); throw new Error(orgLimitMessage(planInfo)) }
      try { const out = await api<{ orgId: string; orgName: string; workspace: Partial<State> }>('POST', '/orgs', o); adopt(out.workspace); adoptOwnName(out.workspace); setActiveOrg(out.orgId); setMemberships(m => [...m, { orgId: out.orgId, orgName: out.orgName, role: 'Owner' }]); try { localStorage.setItem('sentinel.activeOrg', out.orgId) } catch { /* ignore */ } }
      catch (e) { notifyError(errMsg(e)); throw e }
    })()),
    updateOrg: (o: Organization) => fire(call('PATCH', '', { name: o.name, industry: o.industry, location: o.location, timezone: o.timezone, readingTime: o.readingTime ?? '', ownerName: o.ownerName }).then(out => (adoptOwnName(out.workspace), setMemberships)(m => m.map(x => (x.orgId === activeOrg ? { ...x, orgName: out.workspace.org?.name ?? x.orgName } : x))))),
    addUser: (email: string, role: string) => { if (!canAddMember) { notifyError(memberLimitMessage(memberPlan)); return }; fire(call('POST', '/members', { email, role }).then(() => { toast.success(`Added ${email} as ${role}`) })) },
    removeUser: async (id: string, expectedRole?: string) => { const who = st.users.find(u => u.id === id)?.name ?? 'Member'; try { await call('DELETE', `/members/${encodeURIComponent(id)}`, { expectedRole }); toast.success(`${who} was removed from ${st.org?.name ?? 'the workspace'}.`); return true } catch { return false } },
    setUserRole: async (id: string, role: string, expectedRole?: string) => { const who = st.users.find(u => u.id === id)?.name ?? 'Member'; try { await call('PATCH', `/members/${encodeURIComponent(id)}`, { role, expectedRole }); toast.success(`${who} is now ${role}.`); return true } catch { return false } },
    addAsset: async (a: object) => { await call('POST', '/assets', a) }, // rejects on failure so callers can stay on the page
    addAssets: async (list: object[]) => { try { const out = await call<{ errors: string[] }>('POST', '/assets/bulk', { assets: list }); if (out.errors.length) notifyError(`${out.errors.length} asset(s) were not added: ${out.errors[0]}`) } catch { /* the notification shows it */ } },
    updateSignals: async (id: string, signals: SignalConfig[]) => { try { await call('PATCH', `/assets/${id}`, { signals }) } catch { /* the notification shows it */ } },
    setLifecycle: (id: string, lifecycle: Lifecycle) => fire(call('PATCH', `/assets/${id}`, { lifecycle })),
    submitReading: async (assetId: string, values: Record<string, number>) => (await call<{ analysis: Analysis }>('POST', '/readings', { assetId, values })).analysis,
    importReadings: async (rs: Reading[]) => (await call<{ added: Reading[]; errors: string[] }>('POST', '/readings/import', { readings: rs.map(({ assetId, at, values }) => ({ assetId, at, values })) })).added,
    openInvestigation: async (assetId: string, title: string) => { await call('POST', '/investigations', { assetId, title }) },
    setInvStatus: (id: string, status: InvStatus) => fire(call('PATCH', `/investigations/${id}`, { status })),
    addInvNote: (id: string, text: string) => fire(call('POST', `/investigations/${id}/notes`, { text })),
    addMaintenance: (assetId: string, title: string, extra?: Partial<MaintenanceRecord>) => fire(call('POST', '/maintenance', { assetId, title, ...extra })),
    setMaintenanceStatus: (id: string, status: MaintStatus) => fire(call('PATCH', `/maintenance/${id}`, { status })),
    // `finally` ends the wait whether the workspace arrived or the request failed, so a skeleton never outlives its request.
    switchOrg: (id: string) => { setSwitching(true); fire(loadOrg(id).catch(e => { notifyError(errMsg(e)); throw e }).finally(() => setSwitching(false))) },
    newOrg: () => { if (!canCreateOrg) { notifyError(orgLimitMessage(planInfo)); return }; setActiveOrg(null); setSt({ ...EMPTY }) },
    reset: () => fire((async () => { try { await api('DELETE', `/orgs/${activeOrg}`); const rest = memberships.filter(x => x.orgId !== activeOrg); setMemberships(rest); if (rest[0]) await loadOrg(rest[0].orgId); else { setActiveOrg(null); setSt({ ...EMPTY }) } } catch (e) { notifyError(errMsg(e)); throw e } })()),
  }
  useEffect(() => { try { localStorage.setItem(OTHERS, JSON.stringify(others)) } catch { /* storage unavailable */ } }, [others])
  useEffect(() => { if (token) return; try { localStorage.setItem(KEY, JSON.stringify(st)) } catch { /* storage unavailable */ } }, [st, token])
  const tm = (a: Analysis): Analysis => ({ ...a, nextReadingDue: atTime(a.nextReadingDue, st.org?.readingTime, st.org?.timezone) })
  const value = useMemo<WS>(() => {
    const local: Omit<WS, Extra> = {
    ...st,
    createOrg: o => { if (!canCreateOrg) return notifyError(orgLimitMessage(planInfo)); setSt(s => ({ ...s, org: { ...o, id: crypto.randomUUID() }, users: o.ownerName ? [{ id: crypto.randomUUID(), name: o.ownerName, role: 'Owner' }] : [] })) },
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
    newOrg: () => { if (!canCreateOrg) return notifyError(orgLimitMessage(planInfo)); if (st.org) setOthers({ ...others, [st.org.id]: st }); setSt(EMPTY) },
    updateOrg: org => setSt(s => ({ ...s, org })),
    addUser: (name, role) => { if (!canAddMember) return notifyError(memberLimitMessage(memberPlan)); setSt(s => ({ ...s, users: [...s.users, { id: crypto.randomUUID(), name, role }] })); toast.success(`Added ${name} as ${role}`) },
    // Local mode has no accounts, so the one person using the browser is the Owner and every other row is a recorded name.
    removeUser: async id => {
      const target = st.users.find(u => u.id === id), problem = target ? memberManageProblem({ id: '', role: 'Owner' }, target) : 'That person is not a member of this organization'
      if (problem || !target) { notifyError(problem ?? ''); return false }
      setSt(s => ({ ...s, users: s.users.filter(u => u.id !== id) })); toast.success(`${target.name} was removed from ${st.org?.name ?? 'the workspace'}.`); return true
    },
    setUserRole: async (id, role) => {
      const target = st.users.find(u => u.id === id), problem = target ? memberManageProblem({ id: '', role: 'Owner' }, target) : 'That person is not a member of this organization'
      if (problem || !target) { notifyError(problem ?? ''); return false }
      if (role === 'Owner' || role === target.role) { notifyError(role === 'Owner' ? 'An organization has one Owner' : `They are already ${role}`); return false }
      setSt(s => ({ ...s, users: s.users.map(u => (u.id === id ? { ...u, role } : u)) })); toast.success(`${target.name} is now ${role}.`); return true
    },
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
    enterDemo: () => setSt(s => ({ ...s, mode: 'demo' })), exitDemo: () => setSt(s => ({ ...s, mode: 'org' })), // Deletes the active organization only. When others exist in this browser, one of them becomes active instead of dropping into setup.
    reset: () => { const first = Object.values(others).find(o => o.org); if (!first) return setSt(EMPTY); const next = { ...others }; delete next[first.org!.id]; setOthers(next); setSt({ ...EMPTY, ...first, mode: 'org' }) },
    }
    const extra = {
      plan, planInfo, usage: { organizations: orgCount, members: memberCount, memberPlan }, canCreateOrg, canAddMember,
      setPlan: async (id: PlanId) => {
        if (!isPlanId(id)) return 'Unknown plan'
        if (remote) {
          try { const out = await api<{ plan: PlanId }>('PUT', '/plan', { plan: id }); setAccountPlan(planOf(out.plan).id); setSt(s => (s.org && memberships.find(m => m.orgId === activeOrg)?.role === 'Owner' ? { ...s, orgPlan: out.plan } : s)); return null }
          catch (e) { return errMsg(e) }
        }
        const blockers = downgradeBlockers(PLANS[id], { organizations: orgCount, largestOrgMembers: Math.max(peopleIn(st), ...Object.values(others).map(peopleIn)) })
        if (blockers.length) return `You can't move to ${PLANS[id].name} yet. ${blockers.join(' ')}`
        try { localStorage.setItem(PLAN_KEY, id) } catch { /* storage unavailable */ }
        setLocalPlan(id); return null
      },
      // Derived from the token itself: a token whose session has not been resolved yet is loading on the very render it appears. (A separate 'tried' flag that an effect reset a render late let one render through with the token set, no user and an empty workspace, which the Overview read as a brand-new account and answered with onboarding.)
      loading: googlePending || (!!token && resolvedToken !== token), googleLink, linkGoogle, cancelGoogleLink: () => setGoogleLink(null), switching, user, remote, memberships, role: myRole, can: (cap: Cap) => roleCan(cap, myRole), failedLogin, clearError: () => { setFailedLogin(null); toast.dismiss(LOGIN_TOAST) },
      passwordReset,
      startPasswordReset: () => { setPasswordReset({ email: failedLogin ?? '' }); setFailedLogin(null); toast.dismiss(LOGIN_TOAST) },
      cancelPasswordReset: () => { setPasswordReset(null) },
      resetPassword: async (email: string, newPassword: string) => { try { await api('POST', '/auth/reset-password', { email, newPassword }); return true } catch (e) { notifyError(errMsg(e)); return false } },
      changePassword: async (currentPassword: string, newPassword: string) => { try { await api('POST', '/auth/change-password', { currentPassword, newPassword }); return { ok: true as const } } catch (e) { return { ok: false as const, status: e instanceof ApiError ? e.status : 0, message: errMsg(e) } } },
      login: (email: string, password: string) => authCall('/auth/login', { email, password }),
      register: (name: string, email: string, password: string) => authCall('/auth/register', { name, email, password }),
      logout: () => { setToken(null); setTokenState(null); setUser(null); setSwitching(false); setMemberships([]); setActiveOrg(null); setFailedLogin(null); toast.dismiss(LOGIN_TOAST); setPasswordReset(null); setSt(load()); setAccountPlan(DEFAULT_PLAN); setLocalPlan(loadPlan()) },
    }
    return { ...local, ...(remote ? remoteActions : {}), ...extra } as WS
  }, [st, others, token, resolvedToken, switching, user, memberships, activeOrg, failedLogin, passwordReset, localPlan, accountPlan, googlePending, googleLink]) // eslint-disable-line react-hooks/exhaustive-deps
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

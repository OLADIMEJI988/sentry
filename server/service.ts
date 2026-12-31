import crypto from 'node:crypto'
import { analyzeAsset } from '../src/analysis/analyze'
import { downgradeBlockers, hasRoom, isPlanId, memberLimitMessage, orgLimitMessage, planOf, type Plan } from '../src/data/plans'
import { EQUIPMENT, recommendInterval } from '../src/data/equipment'
import { INV_STATUSES, MAINT_STATUSES, ROLES, type Analysis, type Criticality, type InvStatus, type MaintStatus, type OrgAsset, type Reading, type SignalConfig } from '../src/types'
import { atTime, isValidTimeZone } from '../src/utils/time'
import type { DB, OrgData } from './store'
type Body = Record<string, unknown>
export class HttpError extends Error { constructor(public status: number, message: string) { super(message) } }
const bad = (m: string) => new HttpError(400, m)

// Role -> capability table lives in src/data/permissions.ts so the API and the UI share one definition.
export { can, CAP_REFUSAL, type Cap } from '../src/data/permissions'
import { assignableRoles, memberManageProblem } from '../src/data/permissions'

const str = (v: unknown, n: string, max = 200) => { if (typeof v !== 'string' || !v.trim() || v.length > max) throw bad(`${n} is required`); return v.trim() }
const opt = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const finite = (v: unknown, n: string) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(`${n} must be a number`); return v }
const pick = <T extends string>(v: unknown, list: readonly T[], n: string, dflt?: T): T => { if (v === undefined && dflt) return dflt; if (!list.includes(v as T)) throw bad(`${n} must be one of: ${list.join(', ')}`); return v as T }
const get = <T extends { id: string }>(l: T[], id: string, n: string) => { const x = l.find(i => i.id === id); if (!x) throw new HttpError(404, `${n} not found`); return x }
const signalsOf = (v: unknown): SignalConfig[] => {
  if (!Array.isArray(v) || !v.length || v.length > 20) throw bad('signals must be a list of 1-20 readings')
  return v.map(s => { const o = (s ?? {}) as Body, lo = finite(o.lo, 'range minimum'), hi = finite(o.hi, 'range maximum'); if (lo >= hi) throw bad(`${String(o.name)}: minimum must be lower than maximum`); return { name: str(o.name, 'signal name', 60), unit: opt(o.unit, 20), lo, hi } })
}
// Scheduling and analysis live on the server so the UI never decides what a reading means.
async function analyze(d: OrgData, assetId: string): Promise<Analysis> {
  const a = await analyzeAsset(get(d.assets, assetId, 'Asset'), d.readings)
  return { ...a, nextReadingDue: atTime(a.nextReadingDue, d.org.readingTime, d.org.timezone) }
}
const readingOf = (d: OrgData, b: Body, at = Date.now()): Reading => {
  const asset = get(d.assets, str(b.assetId, 'assetId', 60), 'Asset'), raw = (b.values ?? {}) as Body, values: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) { if (!asset.signals.some(s => s.name === k)) throw bad(`${k} is not a reading configured for ${asset.id}`); values[k] = finite(v, k) }
  if (!Object.keys(values).length) throw bad('At least one reading value is required')
  if (b.at !== undefined && (finite(b.at, 'at') < 0 || finite(b.at, 'at') > 8.64e15)) throw bad('at must be a valid time')
  return { id: crypto.randomUUID(), assetId: asset.id, at: b.at === undefined ? at : Math.round(finite(b.at, 'at')), values }
}

// Subscription limits. The account's plan (User.plan) decides how many organizations it owns and how many people each of them holds.
export const planOfUser = (db: DB, userId: string): Plan => planOf(db.users.find(u => u.id === userId)?.plan)
export const ownedOrgs = (db: DB, userId: string) => Object.values(db.orgs).filter(o => o.members.some(m => m.userId === userId && m.role === 'Owner'))
const ownerOf = (d: OrgData) => d.members.find(m => m.role === 'Owner')?.userId
/** The plan an organization runs on: its Owner's plan (the same rule the people limit and `snapshot().orgPlan` follow). */
export const planOfOrg = (db: DB, d: OrgData): Plan => (ownerOf(d) ? planOfUser(db, ownerOf(d)!) : planOf(undefined))
export function setPlan(db: DB, userId: string, b: Body) {
  if (!isPlanId(b.plan)) throw bad('Unknown plan')
  const target = planOf(b.plan), owned = ownedOrgs(db, userId), blockers = downgradeBlockers(target, { organizations: owned.length, largestOrgMembers: Math.max(0, ...owned.map(o => o.members.length)) })
  if (blockers.length) throw new HttpError(409, `You can't move to ${target.name} yet. ${blockers.join(' ')}`)
  const u = db.users.find(x => x.id === userId)!; u.plan = target.id
}

/** Onboarding's "Your name" is the account's own name. Only applied during first-time setup, never once the person owns another organization. */
export function setOwnerName(db: DB, userId: string, orgId: string, value: unknown) {
  if (typeof value !== 'string' || !value.trim() || ownedOrgs(db, userId).some(o => o.org.id !== orgId)) return
  db.users.find(u => u.id === userId)!.name = value.trim().slice(0, 200)
}

export function createOrg(db: DB, userId: string, b: Body): OrgData {
  const tz = str(b.timezone, 'timezone', 80); if (!isValidTimeZone(tz)) throw bad('Unknown timezone')
  const id = crypto.randomUUID()
  const d: OrgData = { createdAt: Date.now(), org: { id, name: str(b.name, 'Organization name'), industry: str(b.industry, 'industry', 60), location: str(b.location, 'location'), timezone: tz }, members: [{ userId, role: 'Owner' }], assets: [], readings: [], analyses: {}, investigations: [], maintenance: [] }
  if (b.readingTime) d.org.readingTime = readingTime(b.readingTime)
  const plan = planOfUser(db, userId) // checked after the input is validated, so a bad request still reports what is wrong with it
  if (!hasRoom(plan.limits.organizations, ownedOrgs(db, userId).length)) throw new HttpError(403, orgLimitMessage(plan))
  setOwnerName(db, userId, id, b.ownerName)
  return (db.orgs[id] = d)
}
const readingTime = (v: unknown) => { if (v === '') return ''; if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad('readingTime must be HH:MM'); return v }
export function patchOrg(d: OrgData, b: Body) {
  if (b.name !== undefined) d.org.name = str(b.name, 'Organization name')
  if (b.industry !== undefined) d.org.industry = str(b.industry, 'industry', 60)
  if (b.location !== undefined) d.org.location = opt(b.location)
  if (b.timezone !== undefined) { const tz = str(b.timezone, 'timezone', 80); if (!isValidTimeZone(tz)) throw bad('Unknown timezone'); d.org.timezone = tz }
  if (b.readingTime !== undefined) d.org.readingTime = readingTime(b.readingTime)
}
export function addMember(db: DB, d: OrgData, b: Body) {
  const email = str(b.email, 'email').toLowerCase(), role = pick(b.role, ROLES, 'role'), user = db.users.find(u => u.email === email)
  if (role === 'Owner') throw bad('An organization has one Owner')
  if (!user) throw new HttpError(404, 'No account with that email. Ask them to create an account first.')
  if (d.members.some(m => m.userId === user.id)) throw new HttpError(409, 'Already a member')
  const owner = ownerOf(d), plan = owner ? planOfUser(db, owner) : planOf(undefined)
  if (!hasRoom(plan.limits.members, d.members.length)) throw new HttpError(403, memberLimitMessage(plan))
  d.members.push({ userId: user.id, role })
}

/** The member being managed, or a 404 when that user is not in this organization (never was, or was already removed). Enforces the shared hierarchy rules (src/data/permissions.ts): 403 with the reason when refused.
 *  `expectedRole` is the role the caller was looking at: when someone else changed it meanwhile, 409 instead of acting on stale information. */
function managedMember(d: OrgData, actor: { userId: string; role: string }, targetId: string, expectedRole: unknown) {
  const m = d.members.find(x => x.userId === targetId)
  if (!m) throw new HttpError(404, 'That person is no longer a member of this organization')
  const problem = memberManageProblem({ id: actor.userId, role: actor.role }, { id: m.userId, role: m.role })
  if (problem) throw new HttpError(403, problem)
  if (expectedRole !== undefined && expectedRole !== m.role) throw new HttpError(409, `Their role has changed to ${m.role} since you opened this. Review it and try again.`)
  return m
}
/** Ends this person's membership of this one organization. Their account, other memberships and the organization's data are untouched. Access ends on their next request, because every org route looks the caller up in `members`. */
export function removeMember(d: OrgData, actor: { userId: string; role: string }, targetId: string, b: Body) {
  managedMember(d, actor, targetId, b.expectedRole); d.members = d.members.filter(x => x.userId !== targetId)
}
export function setMemberRole(d: OrgData, actor: { userId: string; role: string }, targetId: string, b: Body) {
  const role = pick(b.role, ROLES, 'role'), m = managedMember(d, actor, targetId, b.expectedRole)
  if (role === 'Owner') throw bad('An organization has one Owner')
  if (!assignableRoles(actor.role).includes(role)) throw new HttpError(403, `Your role (${actor.role}) cannot assign ${role}`)
  if (role === m.role) throw bad(`They are already ${role}`)
  m.role = role
}

export function addAsset(d: OrgData, b: Body): OrgAsset {
  const id = str(b.id, 'Asset ID', 40), type = str(b.type, 'Equipment type', 40)
  if (!EQUIPMENT[type]) throw bad(`Unknown equipment type "${type}"`)
  if (d.assets.some(a => a.id.toLowerCase() === id.toLowerCase())) throw new HttpError(409, `An asset with ID ${id} already exists`)
  const criticality = pick<Criticality>(b.criticality, ['Low', 'Medium', 'High', 'Critical'], 'criticality', 'Medium')
  const days = b.intervalDays === undefined ? recommendInterval(type, criticality).days : finite(b.intervalDays, 'intervalDays')
  if (!Number.isInteger(days) || days < 1 || days > 365) throw bad('intervalDays must be a whole number from 1 to 365')
  const a: OrgAsset = { id, name: str(b.name, 'Asset name'), type, manufacturer: opt(b.manufacturer), model: opt(b.model), serial: opt(b.serial), location: opt(b.location), system: opt(b.system), criticality, lifecycle: 'Active', signals: b.signals === undefined ? EQUIPMENT[type].signals() : signalsOf(b.signals), intervalDays: days, createdAt: Date.now() }
  d.assets.push(a); return a
}
export function addAssets(d: OrgData, list: unknown) {
  if (!Array.isArray(list) || list.length > 1000) throw bad('assets must be a list of up to 1000 items')
  const added: OrgAsset[] = [], errors: string[] = []
  list.forEach((x, i) => { try { added.push(addAsset(d, (x ?? {}) as Body)) } catch (e) { errors.push(`Item ${i + 1}: ${(e as Error).message}`) } })
  return { added, errors }
}
export async function patchAsset(d: OrgData, id: string, b: Body) {
  const a = get(d.assets, id, 'Asset')
  if (b.lifecycle !== undefined) a.lifecycle = pick(b.lifecycle, ['Active', 'Under Maintenance', 'Out of Service', 'Retired'] as const, 'lifecycle')
  if (b.signals !== undefined) { a.signals = signalsOf(b.signals); if (d.readings.some(r => r.assetId === id)) d.analyses[id] = await analyze(d, id) }
}

export async function submitReading(d: OrgData, b: Body) {
  const r = readingOf(d, b); d.readings.push(r); d.analyses[r.assetId] = await analyze(d, r.assetId); return { reading: r, analysis: d.analyses[r.assetId] }
}
export async function importReadings(d: OrgData, list: unknown) {
  if (!Array.isArray(list) || list.length > 5000) throw bad('readings must be a list of up to 5000 items')
  const seen = new Set(d.readings.map(r => `${r.assetId}|${r.at}`)), added: Reading[] = [], errors: string[] = []
  list.forEach((x, i) => { try { const r = readingOf(d, (x ?? {}) as Body), k = `${r.assetId}|${r.at}`; if (!seen.has(k)) { seen.add(k); added.push(r) } } catch (e) { errors.push(`Item ${i + 1}: ${(e as Error).message}`) } })
  d.readings.push(...added)
  for (const id of new Set(added.map(r => r.assetId))) d.analyses[id] = await analyze(d, id)
  return { added, errors }
}

export function openInvestigation(d: OrgData, b: Body) {
  const a = get(d.assets, str(b.assetId, 'assetId', 60), 'Asset'), open = d.investigations.find(i => i.assetId === a.id && i.status !== 'Resolved' && i.status !== 'Closed')
  if (open) return open
  const inv = { id: crypto.randomUUID(), assetId: a.id, title: str(b.title, 'title'), status: 'Acknowledged' as InvStatus, startedAt: Date.now(), notes: [] }
  d.investigations.push(inv); return inv
}
export const setInvStatus = (d: OrgData, id: string, b: Body) => { get(d.investigations, id, 'Investigation').status = pick<InvStatus>(b.status, INV_STATUSES, 'status') }
export function addNote(d: OrgData, id: string, author: string, b: Body) {
  const text = str(b.text, 'text', 2000); get(d.investigations, id, 'Investigation').notes.unshift({ id: crypto.randomUUID(), author, at: Date.now(), text })
}
export function addMaintenance(d: OrgData, b: Body) {
  const a = get(d.assets, str(b.assetId, 'assetId', 60), 'Asset')
  d.maintenance.push({ id: crypto.randomUUID(), assetId: a.id, title: str(b.title, 'title'), status: 'Scheduled', at: Date.now(), priority: opt(b.priority, 20) || undefined, assignee: opt(b.assignee, 80) || undefined, description: opt(b.description, 2000) || undefined, investigationId: opt(b.investigationId, 60) || undefined })
}
export function setMaintStatus(d: OrgData, id: string, b: Body) {
  const m = get(d.maintenance, id, 'Maintenance record'), status = pick<MaintStatus>(b.status, MAINT_STATUSES, 'status'), a = get(d.assets, m.assetId, 'Asset')
  m.status = status
  if (status === 'In progress') a.lifecycle = 'Under Maintenance'
  if (status === 'Completed') { a.lifecycle = 'Active'; if (d.analyses[a.id]) d.analyses[a.id].nextReadingDue = Date.now() } // verification reading due now
}

export const snapshot = (db: DB, d: OrgData) => ({
  org: d.org, orgPlan: (ownerOf(d) ? planOfUser(db, ownerOf(d)!) : planOf(undefined)).id, assets: d.assets, readings: d.readings, analyses: d.analyses, investigations: d.investigations, maintenance: d.maintenance,
  users: d.members.map(m => { const u = db.users.find(x => x.id === m.userId)!; return { id: u.id, name: u.name, email: u.email, role: m.role } }),
})

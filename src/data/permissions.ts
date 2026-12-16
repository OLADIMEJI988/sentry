import type { Role } from '../types'

/**
 * The single source of truth for what each role may do. The API (server/service.ts, server/app.ts) enforces it and the
 * UI (workspace `can()`, the role-confirmation modal) reads the very same table, so they cannot drift apart.
 */
export type Cap = 'read' | 'records' | 'notes' | 'investigate' | 'maintStatus' | 'assets' | 'org'

const FULL: Cap[] = ['read', 'records', 'notes', 'investigate', 'maintStatus', 'assets', 'org']
export const ROLE_CAPS: Record<Role, Cap[]> = {
  Owner: FULL,
  Admin: FULL,
  'Maintenance Manager': ['read', 'records', 'notes', 'investigate', 'assets'],
  'Reliability Engineer': ['read', 'records', 'notes', 'investigate'],
  Technician: ['read', 'records', 'notes'],
  Viewer: ['read'],
}

export const can = (cap: Cap, role: string | undefined | null) => (role ? (ROLE_CAPS[role as Role]?.includes(cap) ?? false) : false)

/** Completes "Your role (X) cannot …" in API refusals. */
export const CAP_REFUSAL: Record<Cap, string> = {
  read: 'view this workspace',
  records: 'record readings',
  notes: 'add engineer notes',
  investigate: 'manage investigations or schedule maintenance',
  maintStatus: 'change maintenance status',
  assets: 'manage assets',
  org: 'manage team members or organization settings',
}

const PURPOSE: Record<Role, string> = {
  Owner: 'Full control of the organization and its workspace.',
  Admin: 'Runs day-to-day workspace operations and the team.',
  'Maintenance Manager': 'Plans and oversees maintenance work and the asset list.',
  'Reliability Engineer': 'Investigates equipment health and records findings.',
  Technician: 'Takes readings in the field and records what they see.',
  Viewer: 'Read-only access to workspace information.',
}

export interface RoleSummary { role: Role; purpose: string; can: string[]; cannot: string[] }

/**
 * What a role can and cannot do, worded for whoever is granting it. Built from ROLE_CAPS (not typed out per role), so it can
 * only ever describe permissions the application really enforces. Kept to the points that matter, not a full matrix.
 */
export function roleSummary(role: Role): RoleSummary {
  const has = (c: Cap) => ROLE_CAPS[role].includes(c)
  const yes: string[] = [], no: string[] = []
  const line = (ok: boolean, can: string, cannot: string) => (ok ? yes : no).push(ok ? can : cannot)
  line(has('org'), 'Manage team members and organization settings', 'Manage team members or organization settings')
  line(has('assets'), 'Add and edit assets', 'Add or edit assets')
  line(has('maintStatus'), 'Change maintenance statuses', 'Change maintenance statuses')
  if (has('investigate') && has('notes')) yes.push('Open investigations, schedule maintenance and leave engineer notes')
  else if (has('notes')) { yes.push('Leave engineer notes'); no.push('Open investigations or schedule maintenance') }
  else no.push('Open investigations, schedule maintenance or leave engineer notes')
  line(has('records'), 'Record and import readings', 'Record or import readings')
  if (yes.length === 0 && has('read')) yes.push('View assets, readings, alerts and maintenance')
  line(role === 'Owner', 'Delete the organization (Owner only)', 'Delete the organization')
  return { role, purpose: PURPOSE[role], can: yes, cannot: no }
}

/**
 * Who may remove or reassign whom. One rule set, used by the API (the authority) and by the Team list (to decide what to offer).
 * - Only roles holding the `org` capability (Owner, Admin) can manage members at all.
 * - The Owner is never managed: an organization has exactly one Owner, and it cannot be removed, demoted or replaced here.
 * - Nobody manages their own membership (it would let an Admin lock themselves out, or the Owner abandon the organization).
 * - Admins cannot manage other Admins: only the Owner can remove or reassign an Admin.
 * Returns null when allowed, otherwise the reason it is refused.
 */
export function memberManageProblem(actor: { id: string; role: string | undefined | null }, target: { id: string; role: string }): string | null {
  if (!can('org', actor.role)) return `Your role (${actor.role ?? 'none'}) cannot ${CAP_REFUSAL.org}`
  if (target.role === 'Owner') return 'The Owner cannot be removed or have their role changed'
  if (target.id === actor.id) return 'You cannot change or remove your own membership'
  if (target.role === 'Admin' && actor.role !== 'Owner') return 'Only the Owner can remove or reassign an Admin'
  return null
}

/** Roles the acting person may hand out: every role except Owner (an organization has exactly one, and ownership transfer is not part of this flow). Empty for roles that cannot manage members. */
export const assignableRoles = (actorRole: string | undefined | null): Role[] => (can('org', actorRole) ? (Object.keys(ROLE_CAPS) as Role[]).filter(r => r !== 'Owner') : [])

/** Each capability worded as something a person can do (`gain`) and as something they lose (`lose`). Used to explain a role change; derived against ROLE_CAPS, so it can only describe what is really enforced. */
const CAP_CHANGE: Record<Cap, { gain: string; lose: string }> = {
  read: { gain: 'View assets, readings, alerts and maintenance', lose: 'View this workspace' },
  records: { gain: 'Record and import readings', lose: 'Record or import readings' },
  notes: { gain: 'Leave engineer notes on investigations', lose: 'Create engineer notes on investigations' },
  investigate: { gain: 'Open investigations and schedule maintenance', lose: 'Open investigations or schedule maintenance' },
  maintStatus: { gain: 'Change maintenance statuses', lose: 'Change maintenance statuses' },
  assets: { gain: 'Add and edit assets', lose: 'Add or edit assets' },
  org: { gain: 'Manage team members and organization settings (including removing and reassigning members)', lose: 'Manage team members or organization settings' },
}
export interface RoleChange { gained: string[]; lost: string[]; kept: string[]; kind: 'more' | 'less' | 'mixed' | 'same' }
/** What moving from one role to another adds, removes and leaves alone, in the order of the capability table. */
export function roleChange(from: Role, to: Role): RoleChange {
  const a = ROLE_CAPS[from], b = ROLE_CAPS[to], caps = FULL
  const gained = caps.filter(c => b.includes(c) && !a.includes(c)).map(c => CAP_CHANGE[c].gain)
  const lost = caps.filter(c => a.includes(c) && !b.includes(c)).map(c => CAP_CHANGE[c].lose)
  const kept = caps.filter(c => a.includes(c) && b.includes(c)).map(c => CAP_CHANGE[c].gain)
  return { gained, lost, kept, kind: gained.length && lost.length ? 'mixed' : gained.length ? 'more' : lost.length ? 'less' : 'same' }
}

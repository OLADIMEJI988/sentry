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

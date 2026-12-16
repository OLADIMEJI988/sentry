// @vitest-environment node
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { Store } from './store'
import { freshStore } from './testStore'
let url = '', close = () => {}
beforeAll(async () => { const srv = createApp(await freshStore()).listen(0); await new Promise(r => srv.once('listening', r)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; close = () => { srv.close() } })
afterAll(() => close())
const call = async (method: string, path: string, token?: string, body?: unknown) => {
  const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}
const signup = async (email: string, name = email.split('@')[0]) => (await call('POST', '/api/auth/register', undefined, { name, email, password: 'correct-horse' })).body.token as string
const mkOrg = async (t: string, name = 'Acme') => (await call('POST', '/api/orgs', t, { name, industry: 'Manufacturing', location: 'Plant 1', timezone: 'America/New_York' })).body.orgId as string
const pump = { id: 'P-204', name: 'Cooling Pump 01', type: 'Pump', criticality: 'High' }

describe('accounts', () => {
  it('registers, logs in, and never returns password material', async () => {
    const r = await call('POST', '/api/auth/register', undefined, { name: 'Ana', email: 'Ana@Example.com', password: 'correct-horse' })
    expect(r.status).toBe(200); expect(JSON.stringify(r.body)).not.toMatch(/hash|salt|password/i); expect(r.body.user.email).toBe('ana@example.com')
    expect((await call('POST', '/api/auth/login', undefined, { email: 'ana@example.com', password: 'correct-horse' })).status).toBe(200)
    expect((await call('POST', '/api/auth/login', undefined, { email: 'ana@example.com', password: 'wrong-password' })).status).toBe(401)
  })
  it('validates input and rejects duplicates', async () => {
    expect((await call('POST', '/api/auth/register', undefined, { name: 'X', email: 'not-an-email', password: 'correct-horse' })).status).toBe(400)
    expect((await call('POST', '/api/auth/register', undefined, { name: 'X', email: 'x@example.com', password: 'short' })).status).toBe(400)
    await signup('dup@example.com'); expect((await call('POST', '/api/auth/register', undefined, { name: 'D', email: 'dup@example.com', password: 'correct-horse' })).status).toBe(409)
  })
  it('requires a valid, untampered token', async () => {
    expect((await call('GET', '/api/me')).status).toBe(401)
    const t = await signup('tok@example.com'); expect((await call('GET', '/api/me', t)).status).toBe(200)
    expect((await call('GET', '/api/me', t.slice(0, -2) + 'xx')).status).toBe(401)
    expect((await call('GET', '/api/me', 'garbage')).status).toBe(401)
  })
})

describe('password changes', () => {
  const login = (email: string, password: string) => call('POST', '/api/auth/login', undefined, { email, password })
  const change = (t: string | undefined, currentPassword: string, newPassword: string) => call('POST', '/api/auth/change-password', t, { currentPassword, newPassword })
  it('changes the password for a signed-in user after checking the current one', async () => {
    const t = await signup('pw1@example.com')
    expect((await change(undefined, 'correct-horse', 'a-new-password')).status).toBe(401)
    const wrong = await change(t, 'not-my-password', 'a-new-password'); expect(wrong.status).toBe(403); expect(wrong.body.error).toBe('Current password is incorrect')
    expect((await login('pw1@example.com', 'correct-horse')).status).toBe(200) // a refused change leaves the password alone
    expect((await change(t, 'correct-horse', 'short')).status).toBe(400)
    expect((await change(t, 'correct-horse', 'correct-horse')).status).toBe(400)
    const ok = await change(t, 'correct-horse', 'a-new-password'); expect(ok.status).toBe(200); expect(ok.body.token).toBeUndefined(); expect(JSON.stringify(ok.body)).not.toMatch(/hash|salt|a-new-password/)
    expect((await login('pw1@example.com', 'correct-horse')).status).toBe(401) // the old password is dead
    const fresh = await login('pw1@example.com', 'a-new-password'); expect(fresh.status).toBe(200)
    expect((await call('GET', '/api/me', fresh.body.token)).status).toBe(200)
  })
  it('ends every session that was signed in before the change', async () => {
    const a = await signup('pw2@example.com'), b = (await login('pw2@example.com', 'correct-horse')).body.token as string
    expect((await call('GET', '/api/me', a)).status).toBe(200)
    expect((await change(a, 'correct-horse', 'a-new-password')).status).toBe(200)
    expect((await call('GET', '/api/me', a)).status).toBe(401); expect((await call('GET', '/api/me', b)).status).toBe(401)
    expect((await change(b, 'a-new-password', 'x-another-one')).status).toBe(401)
  })
  it('locks out repeated wrong current passwords', async () => {
    const t = await signup('pw3@example.com')
    for (let i = 0; i < 5; i++) expect((await change(t, `wrong-${i}`, 'a-new-password')).status).toBe(403)
    expect((await change(t, 'correct-horse', 'a-new-password')).status).toBe(429)
  })
  it('resets a forgotten password when the in-app reset is switched on, and signs old sessions out', async () => {
    const t = await signup('pw4@example.com'), reset = (email: unknown, newPassword: unknown) => call('POST', '/api/auth/reset-password', undefined, { email, newPassword })
    expect((await reset('pw4@example.com', 'short')).status).toBe(400)
    expect((await reset('nobody@example.com', 'a-new-password')).status).toBe(400)
    expect((await reset('pw4@example.com', 'a-new-password')).status).toBe(200)
    expect((await login('pw4@example.com', 'correct-horse')).status).toBe(401)
    expect((await login('pw4@example.com', 'a-new-password')).status).toBe(200)
    expect((await call('GET', '/api/me', t)).status).toBe(401)
  })
  it('gives one generic answer for unknown addresses, and rate-limits guessing per address', async () => {
    await signup('pw5@example.com')
    const r = await call('POST', '/api/auth/reset-password', undefined, { email: 'missing-account@example.com', newPassword: 'a-new-password' })
    expect(r.status).toBe(400); expect(r.body.error).toMatch(/couldn't reset the password for that email address/)
    for (let i = 0; i < 5; i++) await call('POST', '/api/auth/reset-password', undefined, { email: 'pw5@example.com', newPassword: 'x' })
    expect((await call('POST', '/api/auth/reset-password', undefined, { email: 'pw5@example.com', newPassword: 'a-new-password' })).status).toBe(429)
    expect((await login('pw5@example.com', 'correct-horse')).status).toBe(200) // the blocked attempt changed nothing
  })
  it('is switched off when the server says so (the production default)', async () => {
    const srv = createApp(new Store(null), { inAppReset: false }).listen(0); await new Promise(r => srv.once('listening', r))
    try {
      const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, post = (p: string, b: object) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
      await post('/api/auth/register', { name: 'Z', email: 'z@example.com', password: 'correct-horse' })
      expect((await post('/api/auth/reset-password', { email: 'z@example.com', newPassword: 'a-new-password' })).status).toBe(403)
      expect((await post('/api/auth/login', { email: 'z@example.com', password: 'correct-horse' })).status).toBe(200) // untouched
    } finally { srv.close() }
  })
})

describe('tenant isolation', () => {
  it('keeps each organization private to its members', async () => {
    const a = await signup('a@example.com'), b = await signup('b@example.com'), orgA = await mkOrg(a, 'Acme'), orgB = await mkOrg(b, 'BlueRock')
    await call('POST', `/api/orgs/${orgA}/assets`, a, pump)
    expect((await call('GET', `/api/orgs/${orgA}`, b)).status).toBe(404)
    expect((await call('POST', `/api/orgs/${orgA}/assets`, b, { ...pump, id: 'X-1' })).status).toBe(404)
    expect((await call('GET', `/api/orgs/${orgB}`, b)).body.workspace.assets).toEqual([])
    expect((await call('GET', '/api/me', b)).body.memberships.map((m: { orgName: string }) => m.orgName)).toEqual(['BlueRock'])
  })
})

describe('roles are enforced on the server', () => {
  it('lets Technicians record readings but not manage assets, and Viewers only read', async () => {
    const owner = await signup('own@example.com'), tech = await signup('tech@example.com'), view = await signup('view@example.com'), org = await mkOrg(owner)
    await call('PUT', '/api/plan', owner, { plan: 'startup' }) // this test is about roles; Free would stop at two people
    await call('POST', `/api/orgs/${org}/assets`, owner, pump)
    expect((await call('POST', `/api/orgs/${org}/members`, owner, { email: 'tech@example.com', role: 'Technician' })).status).toBe(200)
    await call('POST', `/api/orgs/${org}/members`, owner, { email: 'view@example.com', role: 'Viewer' })
    expect((await call('POST', `/api/orgs/${org}/readings`, tech, { assetId: 'P-204', values: { Vibration: 5.1 } })).status).toBe(200)
    expect((await call('POST', `/api/orgs/${org}/assets`, tech, { ...pump, id: 'P-9' })).status).toBe(403)
    expect((await call('PATCH', `/api/orgs/${org}`, tech, { name: 'Hijacked' })).status).toBe(403)
    expect((await call('GET', `/api/orgs/${org}`, view)).status).toBe(200)
    expect((await call('POST', `/api/orgs/${org}/readings`, view, { assetId: 'P-204', values: { Vibration: 5.1 } })).status).toBe(403)
    expect((await call('DELETE', `/api/orgs/${org}`, tech)).status).toBe(403)
  })
  it('cannot grant a second Owner or add unknown accounts', async () => {
    const o = await signup('o2@example.com'), org = await mkOrg(o); await signup('p2@example.com')
    expect((await call('POST', `/api/orgs/${org}/members`, o, { email: 'p2@example.com', role: 'Owner' })).status).toBe(400)
    expect((await call('POST', `/api/orgs/${org}/members`, o, { email: 'nobody@example.com', role: 'Viewer' })).status).toBe(404)
  })
})

describe('engineer notes and maintenance status are role-gated on the server', () => {
  const ROLES = ['Admin', 'Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer'] as const
  const setup = async (tag: string) => {
    const owner = await signup(`${tag}-owner@example.com`, 'Olu Owner'), org = await mkOrg(owner)
    await call('PUT', '/api/plan', owner, { plan: 'growth' }) // six people; the roles, not the plan limit, are under test
    await call('POST', `/api/orgs/${org}/assets`, owner, pump)
    const tok: Record<string, string> = { Owner: owner }
    for (const r of ROLES) { const e = `${tag}-${r.replace(/ /g, '')}@example.com`; tok[r] = await signup(e, r); expect((await call('POST', `/api/orgs/${org}/members`, owner, { email: e, role: r })).status).toBe(200) }
    const inv = (await call('POST', `/api/orgs/${org}/investigations`, owner, { assetId: 'P-204', title: 'Vibration' })).body.investigation.id as string
    await call('POST', `/api/orgs/${org}/maintenance`, owner, { assetId: 'P-204', title: 'Inspection', priority: 'High', investigationId: inv })
    const mid = (await call('GET', `/api/orgs/${org}`, owner)).body.workspace.maintenance[0].id as string
    return { org, tok, inv, mid }
  }
  it('lets every role except Viewer leave engineer notes (Technicians could not before)', async () => {
    const { org, tok, inv } = await setup('notes')
    for (const role of ['Owner', ...ROLES.filter(r => r !== 'Viewer')]) {
      const r = await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, tok[role], { text: `Note from ${role}` })
      expect(r.status, role).toBe(200); expect(r.body.workspace.investigations[0].notes[0].author, role).toBe(role === 'Owner' ? 'Olu Owner' : role)
    }
    const denied = await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, tok.Viewer, { text: 'sneaky' })
    expect(denied.status).toBe(403); expect(denied.body.error).toMatch(/role \(Viewer\) cannot add engineer notes/)
    const notes = (await call('GET', `/api/orgs/${org}`, tok.Viewer)).body.workspace.investigations[0].notes as { text: string }[]
    expect(notes).toHaveLength(5); expect(notes.some(n => n.text === 'sneaky')).toBe(false) // the Viewer can still read the history
  })
  it('grants nothing else to the new note permission: Technicians still cannot open investigations or schedule maintenance', async () => {
    const { org, tok, inv } = await setup('notes2')
    expect((await call('POST', `/api/orgs/${org}/investigations`, tok.Technician, { assetId: 'P-204', title: 'X' })).status).toBe(403)
    expect((await call('PATCH', `/api/orgs/${org}/investigations/${inv}`, tok.Technician, { status: 'Resolved' })).status).toBe(403)
    expect((await call('POST', `/api/orgs/${org}/maintenance`, tok.Technician, { assetId: 'P-204', title: 'X' })).status).toBe(403)
    expect((await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, tok.Technician, { text: 'ok' })).status).toBe(200)
  })
  it('lets only Owners and Admins change a maintenance status, and everyone can still read it', async () => {
    const { org, tok, mid } = await setup('maint')
    const start = (await call('GET', `/api/orgs/${org}`, tok.Owner)).body.workspace.maintenance[0].status as string
    for (const role of ['Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer']) {
      const r = await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, tok[role], { status: 'Completed' })
      expect(r.status, role).toBe(403); expect(r.body.error, role).toMatch(new RegExp(`role \\(${role}\\) cannot change maintenance status`))
      expect((await call('GET', `/api/orgs/${org}`, tok[role])).body.workspace.maintenance[0].status, role).toBe(start) // untouched, and readable
    }
    expect((await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, tok.Admin, { status: 'In progress' })).status).toBe(200)
    expect((await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, tok.Owner, { status: 'Completed' })).body.workspace.maintenance[0].status).toBe('Completed')
    expect((await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, undefined, { status: 'Scheduled' })).status).toBe(401) // and no anonymous bypass
  })
  it('keeps other maintenance and role rules as they were', async () => {
    const { org, tok } = await setup('maint2')
    expect((await call('POST', `/api/orgs/${org}/maintenance`, tok['Reliability Engineer'], { assetId: 'P-204', title: 'Bearing' })).status).toBe(200) // still needs `investigate`
    expect((await call('POST', `/api/orgs/${org}/maintenance`, tok.Technician, { assetId: 'P-204', title: 'Bearing' })).status).toBe(403)
    expect((await call('POST', `/api/orgs/${org}/readings`, tok.Technician, { assetId: 'P-204', values: { Vibration: 5.1 } })).status).toBe(200)
    expect((await call('POST', `/api/orgs/${org}/members`, tok.Technician, { email: 'x@example.com', role: 'Viewer' })).status).toBe(403)
  })
})

describe('the monitoring loop', () => {
  it('analyzes readings on the server, schedules by org time, and tracks the maintenance lifecycle', async () => {
    const t = await signup('loop@example.com', 'Lou Loop'), org = await mkOrg(t)
    await call('PATCH', `/api/orgs/${org}`, t, { readingTime: '09:00' })
    const added = await call('POST', `/api/orgs/${org}/assets`, t, pump); expect(added.body.asset.intervalDays).toBe(2) // High-criticality rotating equipment: every 2 days
    for (const v of [5.1, 5.4, 5.3]) expect((await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', values: { Vibration: v } })).body.analysis.status).toBe('Normal')
    const hi = await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', values: { Vibration: 7.8 } })
    expect(hi.body.analysis.status).toMatch(/Investigation|Maintenance|High risk|Critical/); expect(hi.body.analysis.findings.join(' ')).toMatch(/above its expected range/)
    expect(hi.body.workspace.analyses['P-204'].status).toBe(hi.body.analysis.status)
    const inv = await call('POST', `/api/orgs/${org}/investigations`, t, { assetId: 'P-204', title: 'Vibration' }), id = inv.body.investigation.id
    expect((await call('POST', `/api/orgs/${org}/investigations/${id}/notes`, t, { text: 'Checking bearing.' })).body.workspace.investigations[0].notes[0].author).toBe('Lou Loop')
    await call('POST', `/api/orgs/${org}/maintenance`, t, { assetId: 'P-204', title: 'Inspection', priority: 'High', investigationId: id })
    const mid = (await call('GET', `/api/orgs/${org}`, t)).body.workspace.maintenance[0].id
    expect((await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, t, { status: 'In progress' })).body.workspace.assets[0].lifecycle).toBe('Under Maintenance')
    const done = await call('PATCH', `/api/orgs/${org}/maintenance/${mid}`, t, { status: 'Completed' })
    expect(done.body.workspace.assets[0].lifecycle).toBe('Active'); expect(done.body.workspace.analyses['P-204'].nextReadingDue).toBeLessThanOrEqual(Date.now())
  })
  it('rejects invalid readings, ranges and unknown fields', async () => {
    const t = await signup('val@example.com'), org = await mkOrg(t); await call('POST', `/api/orgs/${org}/assets`, t, pump)
    expect((await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', values: { Vibration: 'high' } })).status).toBe(400)
    expect((await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', values: { Banana: 3 } })).status).toBe(400)
    expect((await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'NOPE', values: { Vibration: 3 } })).status).toBe(404)
    expect((await call('PATCH', `/api/orgs/${org}/assets/P-204`, t, { signals: [{ name: 'Vibration', unit: 'mm/s', lo: 9, hi: 2 }] })).status).toBe(400)
    expect((await call('POST', `/api/orgs/${org}/assets`, t, pump)).status).toBe(409)
    expect((await call('POST', '/api/orgs', t, { name: 'Bad', industry: 'Energy', location: 'X', timezone: 'Mars/Base' })).status).toBe(400)
  })
  it('imports readings once: duplicates are ignored and bad rows are reported', async () => {
    const t = await signup('imp@example.com'), org = await mkOrg(t); await call('POST', `/api/orgs/${org}/assets`, t, pump)
    const rows = [{ assetId: 'P-204', at: 1000, values: { Vibration: 5 } }, { assetId: 'P-204', at: 2000, values: { Vibration: 5.2 } }, { assetId: 'X', at: 3000, values: { Vibration: 1 } }]
    const first = await call('POST', `/api/orgs/${org}/readings/import`, t, { readings: rows }); expect(first.body.added).toHaveLength(2); expect(first.body.errors).toHaveLength(1)
    expect((await call('POST', `/api/orgs/${org}/readings/import`, t, { readings: rows })).body.added).toHaveLength(0)
  })
})

describe('persistence', () => {
  it('survives a restart when backed by a file', async () => {
    const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sentinel-')), 'db.json')
    const s1 = new Store(file); s1.db.users.push({ id: 'u', email: 'e@x.co', name: 'E', salt: 's', hash: 'h' }); s1.save()
    expect(new Store(file).db.users[0].email).toBe('e@x.co')
  })
})

describe('subscription plans', () => {
  it('limits the Free plan to one organization and one extra member, and lifts both on Startup', async () => {
    const owner = await signup('plan-own@example.com'), m1 = await signup('plan-m1@example.com'), m2 = await signup('plan-m2@example.com')
    expect((await call('GET', '/api/me', owner)).body.plan).toBe('free')
    const org = await mkOrg(owner)
    const second = await call('POST', '/api/orgs', owner, { name: 'Two', industry: 'Manufacturing', location: 'x', timezone: 'UTC' })
    expect(second.status).toBe(403); expect(second.body.error).toMatch(/Free plan includes 1 organization/)
    expect((await call('POST', `/api/orgs/${org}/members`, owner, { email: 'plan-m1@example.com', role: 'Viewer' })).status).toBe(200)
    const full = await call('POST', `/api/orgs/${org}/members`, owner, { email: 'plan-m2@example.com', role: 'Viewer' })
    expect(full.status).toBe(403); expect(full.body.error).toMatch(/Free plan allows 2 people/)
    expect((await call('PUT', '/api/plan', owner, { plan: 'startup' })).body.plan).toBe('startup')
    expect((await call('GET', `/api/orgs/${org}`, owner)).body.workspace.orgPlan).toBe('startup')
    expect((await call('POST', `/api/orgs/${org}/members`, owner, { email: 'plan-m2@example.com', role: 'Viewer' })).status).toBe(200)
    const m3 = await signup('plan-m3@example.com')
    expect((await call('POST', `/api/orgs/${org}/members`, owner, { email: 'plan-m3@example.com', role: 'Viewer' })).status).toBe(403) // Startup: owner + 2
    expect((await call('POST', '/api/orgs', owner, { name: 'Two', industry: 'Manufacturing', location: 'x', timezone: 'UTC' })).status).toBe(200)
    void m1; void m2; void m3
  })
  it('rejects unknown plans, anonymous changes and downgrades that would not fit', async () => {
    const t = await signup('plan-down@example.com')
    expect((await call('PUT', '/api/plan', undefined, { plan: 'growth' })).status).toBe(401)
    expect((await call('PUT', '/api/plan', t, { plan: 'platinum' })).status).toBe(400)
    await call('PUT', '/api/plan', t, { plan: 'startup' }); await mkOrg(t, 'A'); await mkOrg(t, 'B')
    const r = await call('PUT', '/api/plan', t, { plan: 'free' })
    expect(r.status).toBe(409); expect(r.body.error).toMatch(/own 2 organizations/)
    expect((await call('GET', '/api/me', t)).body.plan).toBe('startup')
  })
  it('does not count organizations a user was invited to against their own limit', async () => {
    const a = await signup('plan-a@example.com'), b = await signup('plan-b@example.com'), orgA = await mkOrg(a, 'A')
    await call('POST', `/api/orgs/${orgA}/members`, a, { email: 'plan-b@example.com', role: 'Admin' })
    expect((await call('POST', '/api/orgs', b, { name: 'Mine', industry: 'Manufacturing', location: 'x', timezone: 'UTC' })).status).toBe(200)
  })
})

describe('removing and reassigning team members', () => {
  const emailOf = (n: string) => `${n}@team.test`
  // Owner plus one member per role, on a plan big enough to hold them all.
  async function team() {
    const owner = await signup(emailOf('own' + Math.random().toString(36).slice(2, 7))), org = await mkOrg(owner)
    await call('PUT', '/api/plan', owner, { plan: 'growth' })
    const people: Record<string, { token: string; id: string }> = {}
    for (const role of ['Admin', 'Admin2', 'Maintenance Manager', 'Technician', 'Viewer']) {
      const email = emailOf(role.replace(/\W/g, '') + Math.random().toString(36).slice(2, 7)), token = await signup(email)
      await call('POST', `/api/orgs/${org}/members`, owner, { email, role: role === 'Admin2' ? 'Admin' : role })
      people[role] = { token, id: (await call('GET', '/api/me', token)).body.user.id }
    }
    const ownerId = (await call('GET', '/api/me', owner)).body.user.id as string
    return { owner, org, ownerId, p: people }
  }
  const roleOf = async (t: string, org: string, id: string) => ((await call('GET', `/api/orgs/${org}`, t)).body.workspace.users as { id: string; role: string }[]).find(u => u.id === id)?.role

  it('lets the Owner remove a member, who then loses the workspace everywhere', async () => {
    const { owner, org, p } = await team(), v = p.Viewer
    expect((await call('GET', `/api/orgs/${org}`, v.token)).status).toBe(200)
    const r = await call('DELETE', `/api/orgs/${org}/members/${v.id}`, owner)
    expect(r.status).toBe(200); expect(r.body.workspace.users.some((u: { id: string }) => u.id === v.id)).toBe(false)
    expect(r.body.workspace.users.length).toBe(5) // everyone else stays
    expect((await call('GET', `/api/orgs/${org}`, v.token)).status).toBe(404) // direct URL / API
    expect((await call('POST', `/api/orgs/${org}/assets`, v.token, pump)).status).toBe(404)
    expect((await call('GET', '/api/me', v.token)).body.memberships.some((m: { orgId: string }) => m.orgId === org)).toBe(false) // gone from their workspace list
    expect((await call('GET', '/api/me', v.token)).status).toBe(200) // account survives
    expect((await call('GET', `/api/orgs/${org}`, owner)).body.workspace.org.name).toBe('Acme') // workspace survives
  })
  it('lets an Admin manage non-admin members but not Admins or the Owner', async () => {
    const { org, ownerId, p } = await team(), a = p.Admin.token
    expect((await call('PATCH', `/api/orgs/${org}/members/${p.Technician.id}`, a, { role: 'Viewer' })).status).toBe(200)
    expect(await roleOf(a, org, p.Technician.id)).toBe('Viewer')
    expect((await call('DELETE', `/api/orgs/${org}/members/${p.Viewer.id}`, a)).status).toBe(200)
    for (const [m, path] of [['PATCH', p.Admin2.id], ['DELETE', p.Admin2.id], ['PATCH', ownerId], ['DELETE', ownerId], ['DELETE', p.Admin.id], ['PATCH', p.Admin.id]] as const)
      expect((await call(m, `/api/orgs/${org}/members/${path}`, a, m === 'PATCH' ? { role: 'Viewer' } : undefined)).status, `${m} ${path}`).toBe(403)
    expect(await roleOf(a, org, ownerId)).toBe('Owner')
  })
  it('lets the Owner manage Admins', async () => {
    const { owner, org, p } = await team()
    expect((await call('PATCH', `/api/orgs/${org}/members/${p.Admin2.id}`, owner, { role: 'Technician' })).status).toBe(200)
    expect((await call('DELETE', `/api/orgs/${org}/members/${p.Admin.id}`, owner)).status).toBe(200)
  })
  it('refuses every other role', async () => {
    const { org, p } = await team()
    for (const role of ['Maintenance Manager', 'Technician', 'Viewer']) {
      const t = p[role].token
      const del = await call('DELETE', `/api/orgs/${org}/members/${p.Viewer.id}`, t), patch = await call('PATCH', `/api/orgs/${org}/members/${p.Technician.id}`, t, { role: 'Viewer' })
      expect(del.status, role).toBe(403); expect(patch.status, role).toBe(403)
    }
    expect(await roleOf(p.Admin.token, org, p.Viewer.id)).toBe('Viewer'); expect(await roleOf(p.Admin.token, org, p.Technician.id)).toBe('Technician')
  })
  it('refuses stale information, no-op changes, and acts only inside this workspace', async () => {
    const { owner, org, p } = await team(), v = p.Viewer.id
    expect((await call('PATCH', `/api/orgs/${org}/members/${v}`, owner, { role: 'Technician', expectedRole: 'Administrator' })).status).toBe(409) // someone else changed it
    expect((await call('PATCH', `/api/orgs/${org}/members/${v}`, owner, { role: 'Viewer' })).status).toBe(400) // already that role
    expect((await call('PATCH', `/api/orgs/${org}/members/${v}`, owner, { role: 'Technician', expectedRole: 'Viewer' })).status).toBe(200)
    expect((await call('DELETE', `/api/orgs/${org}/members/${v}`, owner, { expectedRole: 'Viewer' })).status).toBe(409) // stale: they are Technician now
    expect((await call('DELETE', `/api/orgs/${org}/members/${v}`, owner, { expectedRole: 'Technician' })).status).toBe(200)
    expect((await call('DELETE', `/api/orgs/${org}/members/${v}`, owner)).status).toBe(404) // already removed by someone else
    // a role change here does not touch the same person's role in another workspace
    const o2 = await signup(emailOf('o2' + Math.random().toString(36).slice(2, 7))), org2 = await mkOrg(o2, 'Other'), t = p.Technician
    await call('PUT', '/api/plan', o2, { plan: 'growth' }); const email = (await call('GET', '/api/me', t.token)).body.user.email
    await call('POST', `/api/orgs/${org2}/members`, o2, { email, role: 'Admin' })
    await call('PATCH', `/api/orgs/${org}/members/${t.id}`, owner, { role: 'Viewer' })
    const mem = (await call('GET', '/api/me', t.token)).body.memberships as { orgId: string; role: string }[]
    expect(mem.find(m => m.orgId === org2)?.role).toBe('Admin'); expect(mem.find(m => m.orgId === org)?.role).toBe('Viewer')
  })
  it('applies a new role to what the person can actually do, both ways', async () => {
    const { owner, org, p } = await team(), t = p.Technician, asset = { id: 'P-9', name: 'Pump', type: 'Pump', criticality: 'High' }
    expect((await call('POST', `/api/orgs/${org}/assets`, t.token, asset)).status).toBe(403) // Technician cannot add assets
    await call('PATCH', `/api/orgs/${org}/members/${t.id}`, owner, { role: 'Maintenance Manager' })
    expect((await call('POST', `/api/orgs/${org}/assets`, t.token, asset)).status).toBe(200) // gained, no other setup
    const inv = (await call('POST', `/api/orgs/${org}/investigations`, t.token, { assetId: 'P-9', title: 'x' })).body.investigation.id
    expect((await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, t.token, { text: 'ok' })).status).toBe(200)
    await call('PATCH', `/api/orgs/${org}/members/${t.id}`, owner, { role: 'Viewer' })
    for (const [m, path, b] of [['POST', `/investigations/${inv}/notes`, { text: 'no' }], ['POST', '/readings', { assetId: 'P-9', values: { x: 1 } }], ['POST', '/assets', { ...asset, id: 'P-10' }], ['POST', '/investigations', { assetId: 'P-9', title: 'y' }]] as const)
      expect((await call(m, `/api/orgs/${org}${path}`, t.token, b)).status, path).toBe(403) // revoked, immediately
    expect((await call('GET', `/api/orgs/${org}`, t.token)).status).toBe(200) // read stays
  })
  it('protects the Owner and the one-Owner rule', async () => {
    const { owner, org, ownerId, p } = await team()
    expect((await call('DELETE', `/api/orgs/${org}/members/${ownerId}`, owner)).status).toBe(403) // not even by themselves
    expect((await call('PATCH', `/api/orgs/${org}/members/${ownerId}`, owner, { role: 'Admin' })).status).toBe(403)
    expect((await call('PATCH', `/api/orgs/${org}/members/${p.Viewer.id}`, owner, { role: 'Owner' })).status).toBe(400)
    expect(await roleOf(owner, org, ownerId)).toBe('Owner')
  })
  it('validates the role and the target, and requires sign-in and membership', async () => {
    const { owner, org, p } = await team(), outsider = await signup(emailOf('outsider' + Math.random().toString(36).slice(2, 7)))
    expect((await call('PATCH', `/api/orgs/${org}/members/${p.Viewer.id}`, owner, { role: 'Wizard' })).status).toBe(400)
    expect((await call('PATCH', `/api/orgs/${org}/members/${p.Viewer.id}`, owner, {})).status).toBe(400)
    expect((await call('DELETE', `/api/orgs/${org}/members/not-a-user`, owner)).status).toBe(404)
    expect((await call('DELETE', `/api/orgs/${org}/members/${p.Viewer.id}`)).status).toBe(401)
    expect((await call('DELETE', `/api/orgs/${org}/members/${p.Viewer.id}`, outsider)).status).toBe(404)
  })
  it("removes only this workspace's membership, not the person's other workspaces", async () => {
    const { owner, org, p } = await team(), other = await mkOrg(p.Viewer.token, 'Their own')
    await call('DELETE', `/api/orgs/${org}/members/${p.Viewer.id}`, owner)
    const mem = (await call('GET', '/api/me', p.Viewer.token)).body.memberships as { orgId: string }[]
    expect(mem.map(m => m.orgId)).toEqual([other])
  })
  it('records a removal and a role change in the stored data (the SQL stores sync memberships by diffing this model)', async () => {
    const store = await freshStore(), srv = createApp(store).listen(0); await new Promise(r => srv.once('listening', r))
    const u = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, c = async (m: string, p: string, t?: string, b?: unknown) => { const r = await fetch(u + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: r.status, body: (await r.json()) as Record<string, any> } }
    const reg = async (e: string) => (await c('POST', '/api/auth/register', undefined, { name: e.split('@')[0], email: e, password: 'correct-horse' })).body
    const o = await reg('po@x.test'), a = await reg('pa@x.test'), b = await reg('pb@x.test')
    const org = (await c('POST', '/api/orgs', o.token, { name: 'P', industry: 'Energy', location: 'X', timezone: 'UTC' })).body.orgId
    await c('PUT', '/api/plan', o.token, { plan: 'growth' })
    await c('POST', `/api/orgs/${org}/members`, o.token, { email: 'pa@x.test', role: 'Viewer' }); await c('POST', `/api/orgs/${org}/members`, o.token, { email: 'pb@x.test', role: 'Viewer' })
    await c('PATCH', `/api/orgs/${org}/members/${a.user.id}`, o.token, { role: 'Technician' }); await c('DELETE', `/api/orgs/${org}/members/${b.user.id}`, o.token)
    const members = store.db.orgs[org].members.map(m => `${m.userId}:${m.role}`)
    expect(members).toContain(`${a.user.id}:Technician`); expect(members.some(m => m.startsWith(b.user.id))).toBe(false)
    srv.close()
  })
})

describe('workspace deletion is Owner-only', () => {
  it('refuses Admins and every other role, and the workspace survives', async () => {
    const owner = await signup('delown@x.test'), org = await mkOrg(owner, 'Keep me')
    await call('PUT', '/api/plan', owner, { plan: 'growth' })
    const tokens: Record<string, string> = {}
    for (const role of ['Admin', 'Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer']) {
      const email = `del${role.replace(/\W/g, '')}@x.test`; tokens[role] = await signup(email); await call('POST', `/api/orgs/${org}/members`, owner, { email, role })
      const r = await call('DELETE', `/api/orgs/${org}`, tokens[role]); expect(r.status, role).toBe(403)
    }
    expect((await call('DELETE', `/api/orgs/${org}`)).status).toBe(401)
    expect((await call('GET', `/api/orgs/${org}`, owner)).body.workspace.org.name).toBe('Keep me')
  })
  it("an Owner role elsewhere grants nothing here, and the Owner can delete only their own workspace", async () => {
    const owner = await signup('delown2@x.test'), org = await mkOrg(owner, 'A'), other = await signup('delown3@x.test'), theirs = await mkOrg(other, 'B')
    await call('PUT', '/api/plan', owner, { plan: 'growth' }); await call('POST', `/api/orgs/${org}/members`, owner, { email: 'delown3@x.test', role: 'Viewer' })
    expect((await call('DELETE', `/api/orgs/${org}`, other)).status).toBe(403) // Owner of B, Viewer of A
    expect((await call('GET', `/api/orgs/${theirs}`, other)).status).toBe(200)
    expect((await call('DELETE', `/api/orgs/${org}`, owner)).status).toBe(200)
    expect((await call('GET', `/api/orgs/${org}`, owner)).status).toBe(404); expect((await call('GET', `/api/orgs/${theirs}`, other)).status).toBe(200)
  })
})

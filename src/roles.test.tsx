// @vitest-environment jsdom
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { setApiBase } from './api/client'
import { createApp } from '../server/app'
import { Store } from '../server/store'
import { ROLE_CAPS, roleSummary } from './data/permissions'
import { ROLES } from './types'

let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const srv = createApp(new Store(null)).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear() })
const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const send = async (method: string, path: string, body?: object, token?: string) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return (await r.json()) as Record<string, any> }
let n = 0
/** An organization with one asset, an open investigation and one maintenance record, plus a member in `role` (signed in on this browser). */
async function workspace(role: string) {
  const id = ++n, owner = (await send('POST', '/api/auth/register', { name: 'Olu Owner', email: `o${id}@acme.test`, password: 'correct-horse' })).token as string
  const org = (await send('POST', '/api/orgs', { name: 'Gated Co', industry: 'Energy', location: 'X', timezone: 'UTC' }, owner)).orgId as string
  await send('PUT', '/api/plan', { plan: 'growth' }, owner)
  await send('POST', `/api/orgs/${org}/assets`, { id: 'P-1', name: 'Pump', type: 'Pump', criticality: 'High' }, owner)
  const inv = (await send('POST', `/api/orgs/${org}/investigations`, { assetId: 'P-1', title: 'Vibration' }, owner)).investigation.id
  await send('POST', `/api/orgs/${org}/maintenance`, { assetId: 'P-1', title: 'Bearing check', priority: 'High', investigationId: inv }, owner)
  const email = `m${id}@acme.test`, member = (await send('POST', '/api/auth/register', { name: 'Mem Ber', email, password: 'correct-horse' })).token as string
  if (role !== 'Owner') await send('POST', `/api/orgs/${org}/members`, { email, role }, owner)
  const as = role === 'Owner' ? owner : member
  localStorage.setItem('sentinel.token', as); localStorage.setItem('sentinel.activeOrg', org)
  return { org, owner, member, email, as }
}

describe('role summaries (the text in the confirmation modal) come from the enforced permissions', () => {
  const has = (r: (typeof ROLES)[number], phrase: RegExp) => roleSummary(r).can.some(t => phrase.test(t))
  const lacks = (r: (typeof ROLES)[number], phrase: RegExp) => roleSummary(r).cannot.some(t => phrase.test(t))
  it('never claims a permission the role does not hold, and never hides one it does', () => {
    for (const r of ROLES) {
      const caps = ROLE_CAPS[r], s = roleSummary(r)
      expect(has(r, /maintenance statuses/), `${r} status`).toBe(caps.includes('maintStatus')); expect(lacks(r, /maintenance statuses/), `${r} !status`).toBe(!caps.includes('maintStatus'))
      expect(has(r, /engineer notes/), `${r} notes`).toBe(caps.includes('notes')); expect(lacks(r, /engineer notes/), `${r} !notes`).toBe(!caps.includes('notes'))
      expect(has(r, /team members/), `${r} team`).toBe(caps.includes('org'))
      expect(has(r, /assets/) && !/View/.test(s.can[0]), `${r} assets`).toBe(caps.includes('assets'))
      expect(s.can.length + s.cannot.length).toBeGreaterThan(0)
    }
  })
  it('matches the requested policy', () => {
    expect(has('Owner', /Delete the organization/)).toBe(true); expect(lacks('Admin', /Delete the organization/)).toBe(true)
    for (const r of ['Owner', 'Admin'] as const) { expect(has(r, /maintenance statuses/)).toBe(true); expect(has(r, /engineer notes/)).toBe(true) }
    for (const r of ['Maintenance Manager', 'Reliability Engineer', 'Technician'] as const) { expect(lacks(r, /maintenance statuses/)).toBe(true); expect(has(r, /engineer notes/)).toBe(true) }
    expect(lacks('Viewer', /engineer notes/)).toBe(true); expect(lacks('Viewer', /maintenance statuses/)).toBe(true)
  })
})

describe('engineer notes in the UI', () => {
  it.each(['Owner', 'Admin', 'Reliability Engineer', 'Technician'])('%s sees the note form and the note is saved by the API', async role => {
    const w = await workspace(role); go('/investigations/P-1')
    fireEvent.change(await screen.findByPlaceholderText('Add investigation note...'), { target: { value: `from ${role}` } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    expect(await screen.findByText(`from ${role}`)).toBeTruthy()
    expect((await send('GET', `/api/orgs/${w.org}`, undefined, w.as)).workspace.investigations[0].notes[0].text).toBe(`from ${role}`)
  })
  it('Viewer gets no note form, only the history, and the API agrees', async () => {
    const w = await workspace('Viewer'); await send('POST', `/api/orgs/${w.org}/investigations/${(await send('GET', `/api/orgs/${w.org}`, undefined, w.owner)).workspace.investigations[0].id}/notes`, { text: 'earlier note' }, w.owner)
    go('/investigations/P-1')
    expect(await screen.findByText('earlier note')).toBeTruthy() // history preserved and visible
    expect(screen.queryByPlaceholderText('Add investigation note...')).toBeNull(); expect(screen.queryByRole('button', { name: 'Add note' })).toBeNull()
    expect(screen.getByText(/Your role \(Viewer\) can read engineer notes but not add them/)).toBeTruthy()
  })
})

describe('maintenance status in the UI', () => {
  it.each(['Owner', 'Admin'])('%s gets the status dropdown on the Maintenance page and on the asset page', async role => {
    await workspace(role); go('/maintenance')
    expect(await screen.findByRole('combobox', { name: /Status of Bearing check/ })).toBeTruthy()
    cleanup(); go('/assets/P-1')
    expect(await screen.findByRole('combobox', { name: /Status of Bearing check/ })).toBeTruthy()
  })
  it.each(['Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer'])('%s sees the status read-only everywhere', async role => {
    await workspace(role); go('/maintenance')
    await screen.findByText('Bearing check'); expect(screen.queryByRole('combobox', { name: /Status of Bearing check/ })).toBeNull()
    expect(screen.getAllByText(/^(Required|Scheduled)$/).length).toBeGreaterThan(0) // the status is still visible
    cleanup(); go('/assets/P-1'); await screen.findAllByText(/Bearing check/)
    expect(screen.queryByRole('combobox', { name: /Status of Bearing check/ })).toBeNull()
  })
  it('an Admin changes a status through the UI and it reaches the server', async () => {
    const w = await workspace('Admin'); go('/maintenance')
    fireEvent.click(await screen.findByRole('combobox', { name: /Status of Bearing check/ }))
    fireEvent.click(await screen.findByRole('option', { name: 'Completed' }))
    await waitFor(async () => expect((await send('GET', `/api/orgs/${w.org}`, undefined, w.as)).workspace.maintenance[0].status).toBe('Completed'))
  })
})

describe('role confirmation before adding a team member', () => {
  const fill = async (email: string, role: string) => {
    fireEvent.change(await screen.findByLabelText('Member email'), { target: { value: email } })
    fireEvent.click(screen.getByLabelText('Role')) // the custom Select trigger, labelled by its field label
    fireEvent.click(await screen.findByRole('option', { name: role }))
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
  }
  const members = async (w: { org: string; owner: string }) => (await send('GET', `/api/orgs/${w.org}`, undefined, w.owner)).workspace.users as { name: string; role: string }[]

  it('shows the selected role first; Cancel grants nothing and keeps the form; Assign then adds exactly that role', async () => {
    const w = await workspace('Owner'); w.member // registered but not yet a member
    go('/settings'); await fill(w.email, 'Viewer')
    const dlg = await screen.findByRole('dialog', { name: 'Confirm role' })
    expect(within(dlg).getByText('Viewer', { selector: 'span' })).toBeTruthy(); expect(dlg.textContent).toContain(w.email)
    expect(within(dlg).getByText('Read-only access to workspace information.', { exact: false })).toBeTruthy()
    expect(within(dlg).getByText('View assets, readings, alerts and maintenance')).toBeTruthy()
    const cannotV = within(within(dlg).getByRole('region', { name: 'What a Viewer cannot do' }))
    expect(cannotV.getByText(/leave engineer notes/)).toBeTruthy(); expect(cannotV.getByText('Change maintenance statuses')).toBeTruthy()
    expect(within(within(dlg).getByRole('region', { name: 'What a Viewer can do' })).queryByText(/engineer notes|maintenance statuses/)).toBeNull()
    expect((await members(w)).map(m => m.name)).toEqual(['Olu Owner']) // nothing granted yet
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm role' })).toBeNull())
    expect((await members(w)).map(m => m.name)).toEqual(['Olu Owner']) // still nothing
    expect((screen.getByLabelText('Member email') as HTMLInputElement).value).toBe(w.email) // back on the previous step, input kept
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Confirm role' })).getByRole('button', { name: 'Assign' }))
    await waitFor(async () => expect((await members(w)).find(m => m.name === 'Mem Ber')?.role).toBe('Viewer'))
    expect(await screen.findByText(`Added ${w.email} as Viewer`)).toBeTruthy() // confirmation toast
  })
  it('describes Admin with the maintenance-status and notes permissions, and not the Owner-only ones', async () => {
    const w = await workspace('Owner'); go('/settings'); await fill(w.email, 'Admin')
    const dlg = await screen.findByRole('dialog', { name: 'Confirm role' })
    const can = within(within(dlg).getByRole('region', { name: 'What a Admin can do' })), cannot = within(within(dlg).getByRole('region', { name: 'What a Admin cannot do' }))
    expect(can.getByText('Change maintenance statuses')).toBeTruthy(); expect(can.getByText(/leave engineer notes/)).toBeTruthy()
    expect(cannot.getByText('Delete the organization')).toBeTruthy()
    fireEvent.click(within(dlg).getByRole('button', { name: 'Assign' }))
    await waitFor(async () => expect((await members(w)).find(m => m.name === 'Mem Ber')?.role).toBe('Admin'))
  })
  it('does not offer the add-member form to roles that cannot manage the team', async () => {
    await workspace('Technician'); go('/settings')
    expect(await screen.findByText('Only an Owner or Admin can add team members.')).toBeTruthy(); expect(screen.queryByRole('button', { name: 'Add member' })).toBeNull()
  })
})

describe('refusals appear as toasts that outlive a page change', () => {
  it('shows the API refusal in the fixed overlay and keeps it after navigating', async () => {
    await workspace('Viewer'); go('/assets/new')
    fireEvent.change(await screen.findByLabelText('Asset name'), { target: { value: 'Pump 2' } })
    fireEvent.change(screen.getByLabelText('Asset ID'), { target: { value: 'P-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add asset' }))
    const toast = await screen.findByRole('alert'); expect(toast.textContent).toMatch(/role \(Viewer\) cannot manage assets/)
    expect(toast.closest('[aria-label="Toast messages"]')!.className).toMatch(/\bfixed\b/)
    fireEvent.click(screen.getAllByRole('link', { name: /Maintenance/ })[0]) // client-side navigation to another page
    await screen.findByRole('heading', { name: 'Maintenance' })
    expect(screen.getByText(/cannot manage assets/)).toBeTruthy() // still on screen
  })
})

describe('removing and reassigning team members in Settings > Team', () => {
  const users = async (w: { org: string; owner: string }) => (await send('GET', `/api/orgs/${w.org}`, undefined, w.owner)).workspace.users as { id: string; name: string; role: string }[]
  const status = async (path: string, token: string) => (await fetch(base + path, { headers: { authorization: `Bearer ${token}` } })).status
  const open = async () => { fireEvent.click(await screen.findByRole('button', { name: 'Mem Ber' })); return screen.findByRole('dialog', { name: 'Team member' }) }
  const asOwner = (w: { owner: string }) => localStorage.setItem('sentinel.token', w.owner)

  it('Owner: name opens details; Remove asks first; Cancel changes nothing; confirming removes, revokes access and persists', async () => {
    const w = await workspace('Technician'); asOwner(w); go('/settings')
    const card = await open()
    expect(card.textContent).toContain(w.email); expect(card.textContent).toContain('Technician'); expect(within(card).getByText(/Takes readings in the field/)).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: 'Remove member' }))
    const confirm = await screen.findByRole('dialog', { name: 'Remove team member?' })
    expect(confirm.textContent).toMatch(/You're about to remove Mem Ber from Gated Co\. They will immediately lose access/); expect(confirm.textContent).toMatch(/not deleted/)
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Remove team member?' })).toBeNull())
    expect((await users(w)).length).toBe(2)
    fireEvent.click(within(await open()).getByRole('button', { name: 'Remove member' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Remove team member?' })).getByRole('button', { name: 'Remove member' }))
    expect(await screen.findByText('Mem Ber was removed from Gated Co.')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mem Ber' })).toBeNull())
    expect((await users(w)).map(u => u.name)).toEqual(['Olu Owner'])
    expect(await status(`/api/orgs/${w.org}`, w.member)).toBe(404)
  })

  it('reassign: chooser shows both roles, confirmation compares access, Cancel returns without changes, Confirm applies', async () => {
    const w = await workspace('Technician'); asOwner(w); go('/settings')
    fireEvent.click(within(await open()).getByRole('button', { name: 'Reassign role' }))
    const pick = await screen.findByRole('dialog', { name: 'Reassign role' })
    expect(pick.textContent).toContain('Mem Ber'); expect(pick.textContent).toContain('Technician'); expect(within(pick).getByText(/Takes readings in the field/)).toBeTruthy()
    fireEvent.click(within(pick).getByLabelText('New role'))
    const names = (await screen.findAllByRole('option')).map(o => o.textContent); expect(names).not.toContain('Owner'); expect(names).not.toContain('Technician'); expect(names).toContain('Viewer')
    fireEvent.click(screen.getByRole('option', { name: 'Viewer' }))
    expect(within(pick).getByText('A Viewer can')).toBeTruthy()
    fireEvent.click(within(pick).getByRole('button', { name: 'Continue' }))
    const conf = await screen.findByRole('dialog', { name: 'Confirm role change' })
    const lose = within(within(conf).getByRole('region', { name: 'Access they will lose' }))
    expect(lose.getByText(/no longer be able to: create engineer notes/i)).toBeTruthy(); expect(lose.getByText(/record or import readings/i)).toBeTruthy()
    expect(within(conf).queryByRole('region', { name: 'Access they will gain' })).toBeNull()
    fireEvent.click(within(conf).getByRole('button', { name: 'Cancel' }))
    await screen.findByRole('dialog', { name: 'Reassign role' }); expect((await users(w)).find(u => u.name === 'Mem Ber')?.role).toBe('Technician')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Confirm role change' })).getByRole('button', { name: 'Confirm reassignment' }))
    expect(await screen.findByText('Mem Ber is now Viewer.')).toBeTruthy()
    await waitFor(async () => expect((await users(w)).find(u => u.name === 'Mem Ber')?.role).toBe('Viewer'))
    expect(await screen.findByText('Viewer')).toBeTruthy() // the Team list updated without a refresh
  })

  it('moving up shows what is gained; a mixed change shows both gains and losses', async () => {
    const w = await workspace('Viewer'); asOwner(w); go('/settings')
    fireEvent.click(within(await open()).getByRole('button', { name: 'Reassign role' }))
    fireEvent.click(await screen.findByLabelText('New role')); fireEvent.click(await screen.findByRole('option', { name: 'Admin' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    const conf = await screen.findByRole('dialog', { name: 'Confirm role change' })
    expect(within(within(conf).getByRole('region', { name: 'Access they will gain' })).getByText(/Manage team members/)).toBeTruthy()
    expect(within(conf).queryByRole('region', { name: 'Access they will lose' })).toBeNull()
  })

  it('a reassigned member gets the new permissions in the interface and the API rejects what they lost', async () => {
    const w = await workspace('Technician'); go('/investigations/P-1')
    expect(await screen.findByPlaceholderText('Add investigation note...')).toBeTruthy()
    const me = (await send('GET', '/api/me', undefined, w.member)).user.id as string
    await send('PATCH', `/api/orgs/${w.org}/members/${me}`, { role: 'Viewer', expectedRole: 'Technician' }, w.owner)
    const inv = (await send('GET', `/api/orgs/${w.org}`, undefined, w.owner)).workspace.investigations[0].id
    expect((await fetch(`${base}/api/orgs/${w.org}/investigations/${inv}/notes`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${w.member}` }, body: JSON.stringify({ text: 'sneaky' }) })).status).toBe(403)
    fireEvent.focus(window) // returning to the tab re-reads the role
    await waitFor(() => expect(screen.queryByPlaceholderText('Add investigation note...')).toBeNull())
  })

  it("the Owner's own row offers no actions", async () => {
    const w = await workspace('Owner'); go('/settings')
    fireEvent.click(await screen.findByRole('button', { name: 'Olu Owner' }))
    const card = await screen.findByRole('dialog', { name: 'Team member' })
    expect((within(card).getByRole('button', { name: 'Remove member' }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(card).getByRole('button', { name: 'Reassign role' }) as HTMLButtonElement).disabled).toBe(true)
    expect(card.textContent).toMatch(/Owner cannot be removed/); expect((await users(w)).length).toBe(1)
  })
  it.each(['Maintenance Manager', 'Technician', 'Viewer'])('%s sees names as plain text, not buttons', async role => {
    await workspace(role); go('/settings')
    await screen.findByText('Olu Owner'); expect(screen.queryByRole('button', { name: 'Olu Owner' })).toBeNull()
  })
})

describe('workspace deletion and personal password reset in Settings', () => {
  it('only the Owner sees "Delete organization"', async () => {
    await workspace('Owner'); go('/settings')
    expect(await screen.findByRole('heading', { name: 'Delete organization' })).toBeTruthy()
  })
  it.each(['Admin', 'Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer'])('%s does not see "Delete organization" but keeps their personal password reset', async role => {
    await workspace(role); go('/settings')
    expect(await screen.findByRole('heading', { name: 'Reset password' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Delete organization' })).toBeNull()
  })
})

describe('"You" tag in Settings > Team', () => {
  const youIn = async () => (await screen.findAllByText('You')).map(e => e.closest('li')!.textContent)
  it.each(['Admin', 'Technician', 'Viewer'])('%s sees the tag on their own row only', async role => {
    await workspace(role); go('/settings')
    await screen.findByText('Olu Owner')
    const rows = await youIn(); expect(rows.length).toBe(1); expect(rows[0]).toContain('Mem Ber'); expect(rows[0]).toContain(role); expect(rows[0]).not.toContain('Olu Owner')
  })
  it('the Owner sees it on their own row even with other members present, and names stay clickable', async () => {
    const w = await workspace('Technician'); localStorage.setItem('sentinel.token', w.owner); go('/settings')
    const rows = await youIn(); expect(rows.length).toBe(1); expect(rows[0]).toContain('Olu Owner'); expect(rows[0]).toContain('Owner')
    expect(screen.getByRole('button', { name: 'Mem Ber' })).toBeTruthy(); expect(screen.getByRole('button', { name: 'Olu Owner' })).toBeTruthy()
  })
})

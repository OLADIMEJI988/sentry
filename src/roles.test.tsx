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

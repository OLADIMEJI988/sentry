// @vitest-environment jsdom
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { setApiBase } from './api/client'
import { createApp } from '../server/app'
import { Store } from '../server/store'

let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const srv = createApp(new Store(null)).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear() })
const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const server = async (path: string) => (await fetch(base + path, { headers: { authorization: `Bearer ${localStorage.getItem('sentinel.token')}` } })).json() as Promise<Record<string, any>>

describe('the app against the real server', () => {
  it('registers, creates an organization and asset, and gets the analysis from the server', async () => {
    go('/login')
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ana Reyes' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@acme.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Acme Manufacturing' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Plant 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('heading', { name: 'Add your first equipment' })).toBeTruthy() // onboarding step 2, still on Overview
    fireEvent.change(await screen.findByLabelText('Asset name'), { target: { value: 'Cooling Pump 01' } })
    fireEvent.change(screen.getByLabelText('Asset ID'), { target: { value: 'P-204' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add asset' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save monitoring plan' }))
    expect(await screen.findByText('Your first reading is ready.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Vibration \(mm\/s\)/), { target: { value: '7.8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit readings' }))
    expect(await screen.findByText('Sentry assessment')).toBeTruthy()
    expect(screen.getAllByText('Investigation recommended').length).toBeGreaterThan(0)
    const me = await server('/api/me'), orgId = me.memberships[0].orgId, ws = (await server(`/api/orgs/${orgId}`)).workspace
    expect(me.memberships[0]).toMatchObject({ orgName: 'Acme Manufacturing', role: 'Owner' })
    expect(ws.assets).toHaveLength(1); expect(ws.readings).toHaveLength(1); expect(ws.analyses['P-204'].status).toBe('Investigation recommended')
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2') ?? '{}').assets ?? []).toEqual([]) // server data is not mirrored into browser storage
  })

  it('restores the signed-in workspace after a reload', async () => {
    const reg = await (await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Bo', email: 'bo@acme.test', password: 'correct-horse' }) })).json()
    const org = await (await fetch(`${base}/api/orgs`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${reg.token}` }, body: JSON.stringify({ name: 'BlueRock Energy', industry: 'Energy', location: 'Site 2', timezone: 'UTC' }) })).json()
    expect(org.orgName).toBe('BlueRock Energy')
    localStorage.setItem('sentinel.token', reg.token)
    go('/')
    expect(await screen.findByRole('heading', { name: 'Add your first equipment' })).toBeTruthy() // an organization with no assets resumes onboarding at step 2
    expect((await screen.findAllByText(/BlueRock Energy/)).length).toBeGreaterThan(0)
    expect(screen.queryByText('Signed in as', { exact: false })).toBeNull() // sidebar sign-out block was removed
  })

  it('confirms before logging out: Cancel keeps the session, Logout ends it', async () => {
    const reg = await (await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Cy', email: 'cy@acme.test', password: 'correct-horse' }) })).json() as { token: string }
    await fetch(`${base}/api/orgs`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${reg.token}` }, body: JSON.stringify({ name: 'Logout Co', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }) })
    localStorage.setItem('sentinel.token', reg.token)
    go('/settings')
    const out = await screen.findByRole('button', { name: 'Logout' })
    // signed in: the local "Reset Workspace" is never offered. Deleting the organization is a separate, Owner-only action with typed confirmation.
    expect(screen.queryByText('Reset Workspace')).toBeNull(); expect(screen.queryByText('Confirm Delete')).toBeNull()
    expect(screen.queryByRole('button', { name: /reset workspace/i })).toBeNull() // (the account's own "Reset Password" is offered here, and tested in passwordReset.test.tsx)
    fireEvent.click(out)
    expect(screen.getByRole('dialog', { name: 'Confirm Logout' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(localStorage.getItem('sentinel.token')).toBe(reg.token)
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Logout' }))
    await waitFor(() => expect(localStorage.getItem('sentinel.token')).toBeNull())
    expect(await screen.findByRole('button', { name: 'Create an account' })).toBeTruthy()
  })

  it('lets the Owner delete the organization only after typing its name', async () => {
    const reg = await (await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Di', email: 'di@acme.test', password: 'correct-horse' }) })).json() as { token: string }
    await fetch(`${base}/api/orgs`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${reg.token}` }, body: JSON.stringify({ name: 'Doomed Co', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }) })
    localStorage.setItem('sentinel.token', reg.token)
    go('/settings')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete organization' }))
    const dlg = await screen.findByRole('dialog', { name: 'Delete organization' }), confirm = within(dlg).getByRole('button', { name: 'Delete organization' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.change(within(dlg).getByLabelText('Organization name to confirm'), { target: { value: 'Doomed Co' } })
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)
    await waitFor(async () => expect((await server('/api/me')).memberships).toEqual([]))
  })

  it('shows the server\'s reason when an action is refused', async () => {
    const post = async (path: string, body: object, token?: string) => (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json() as Promise<Record<string, any>>
    const owner = await post('/api/auth/register', { name: 'Own', email: 'own@acme.test', password: 'correct-horse' }), viewer = await post('/api/auth/register', { name: 'Vee', email: 'vee@acme.test', password: 'correct-horse' })
    const org = await post('/api/orgs', { name: 'Gated Co', industry: 'Energy', location: 'X', timezone: 'UTC' }, owner.token)
    await post(`/api/orgs/${org.orgId}/members`, { email: 'vee@acme.test', role: 'Viewer' }, owner.token)
    localStorage.setItem('sentinel.token', viewer.token); localStorage.setItem('sentinel.activeOrg', org.orgId)
    go('/assets/new')
    fireEvent.change(await screen.findByLabelText('Asset name'), { target: { value: 'Pump' } })
    fireEvent.change(screen.getByLabelText('Asset ID'), { target: { value: 'P-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add asset' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/role \(Viewer\) cannot manage assets/)
    await waitFor(() => expect(vi.isMockFunction(console.error)).toBe(false))
  })
})

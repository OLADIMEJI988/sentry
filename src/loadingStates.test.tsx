// @vitest-environment jsdom
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { setApiBase } from './api/client'
import { createApp } from '../server/app'
import { Store } from '../server/store'
import { AiChatSkeleton, AiConversationSkeleton, AiThreadListSkeleton, AssetsSkeleton } from './components/PageSkeletons'
import { Skeleton, SkeletonRegion } from './components/Skeleton'

const realFetch = globalThis.fetch
let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const srv = createApp(new Store(null)).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear(); globalThis.fetch = realFetch })

const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const skeleton = () => document.querySelector('[data-skeleton]')?.getAttribute('data-skeleton') ?? null
/** The branded screen is the only thing that renders the logo sweep. */
const branded = () => document.querySelector('.logo-sweep') !== null
const settled = () => waitFor(() => expect(skeleton()).toBeNull())

/** Holds requests whose URL matches until released, or answers them with a failure. */
function gate(match: RegExp, fail = false) {
  let release = () => {}; const open = new Promise<void>(r => { release = r })
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!match.test(String(input instanceof Request ? input.url : input))) return realFetch(input, init)
    await open
    return fail ? new Response(JSON.stringify({ error: 'Server unavailable' }), { status: 500, headers: { 'content-type': 'application/json' } }) : realFetch(input, init)
  }) as typeof fetch
  return release
}

const D = 864e5, now = Date.now()
const asset = { id: 'P-1', name: 'Pump one', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: 'Cooling', criticality: 'High', lifecycle: 'Active', intervalDays: 1, createdAt: now - 30 * D, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 1, hi: 8 }] }
const org = { id: 'o', name: 'Acme', industry: 'Energy', location: 'Site', timezone: 'UTC', ownerName: 'Sam' }
const seedLocal = () => localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org, users: [], assets: [asset], readings: [], analyses: {}, maintenance: [], investigations: [{ id: 'i1', assetId: 'P-1', title: 'Check', status: 'Acknowledged', startedAt: now, notes: [] }] }))

describe('skeleton building blocks', () => {
  it('announces one status, hides the placeholders, and exposes the page name', () => {
    render(<SkeletonRegion name="x" label="Loading things…"><Skeleton className="h-4 w-4" /></SkeletonRegion>)
    const r = screen.getByRole('status')
    expect(r.getAttribute('aria-busy')).toBe('true'); expect(r.getAttribute('data-skeleton')).toBe('x')
    expect(screen.getByText('Loading things…').className).toContain('sr-only')
    expect(r.querySelector('[aria-hidden]')).not.toBeNull()
  })
  it('page skeletons never use the branded loader', () => {
    render(<><AssetsSkeleton org /><AiChatSkeleton /><AiThreadListSkeleton /><AiConversationSkeleton /></>)
    expect(branded()).toBe(false)
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })
  it('the assets skeleton has the real table shape: 8 columns for an organization, 6 for sample data', () => {
    const { container, rerender } = render(<AssetsSkeleton org />)
    expect(container.querySelectorAll('thead th')).toHaveLength(8)
    rerender(<AssetsSkeleton />); expect(container.querySelectorAll('thead th')).toHaveLength(6)
  })
})

describe('page skeletons on first visit', () => {
  const org_: [string, string][] = [
    ['/', 'org-overview'], ['/assets', 'org-assets'], ['/assets/new', 'add-asset'], ['/assets/P-1', 'org-asset-detail'], ['/maintenance', 'org-maintenance'],
    ['/investigations', 'org-investigations'], ['/investigations/P-1', 'org-investigation-detail'], ['/alerts', 'org-alerts'], ['/settings', 'settings'],
    ['/billing', 'billing'], ['/readings', 'readings'], ['/readings/P-1', 'reading-entry'],
  ]
  for (const [path, name] of org_) it(`Local Mode ${path} shows its own skeleton, never the branded screen`, async () => {
    seedLocal(); go(path)
    expect(skeleton()).toBe(name); expect(branded()).toBe(false)
    await settled()
    expect(branded()).toBe(false); expect(screen.queryByRole('alert')).toBeNull() // resolved to the page, not to an error
  })
  const demo: [string, string][] = [
    ['/', 'overview'], ['/assets', 'assets'], ['/assets/P-204', 'asset-detail'], ['/investigations', 'investigations'],
    ['/investigations/P-204', 'investigation-detail'], ['/alerts', 'alerts'], ['/maintenance', 'maintenance'],
  ]
  for (const [path, name] of demo) it(`sample data ${path} shows its own skeleton`, async () => {
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'demo' })); go(path)
    expect(skeleton()).toBe(name); expect(branded()).toBe(false)
    await settled(); expect(screen.queryByRole('alert')).toBeNull()
  })
  it('the sign-in page is not behind any skeleton', () => {
    go('/login'); expect(skeleton()).toBeNull(); expect(screen.getByRole('button', { name: 'Create an account' })).toBeTruthy()
  })
})

describe('authentication keeps the branded screen', () => {
  it('shows it (and no skeleton) while a new account is signed in automatically, then the app', async () => {
    const release = gate(/\/api\/me$/)
    go('/login')
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ana Reyes' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana-load@acme.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(branded()).toBe(true))
    expect(screen.getByText('Loading your workspace...')).toBeTruthy(); expect(skeleton()).toBeNull()
    act(() => release())
    await waitFor(() => expect(branded()).toBe(false))
  })
  it('shows it when an existing account signs in', async () => {
    const reg = await (await realFetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Bo', email: 'bo-load@acme.test', password: 'correct-horse' }) })).json()
    expect(reg.token).toBeTruthy()
    const release = gate(/\/api\/me$/)
    go('/login')
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'bo-load@acme.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(branded()).toBe(true)); expect(skeleton()).toBeNull()
    act(() => release()); await waitFor(() => expect(branded()).toBe(false))
  })
})

describe('signed-in loading behaviour', () => {
  /** An account that owns two organizations, signed in on /assets. */
  async function twoOrgs() {
    const j = async (method: string, p: string, token?: string, body?: unknown) => (await realFetch(`${base}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json()
    const email = `two-${Math.random().toString(36).slice(2)}@acme.test`
    const reg = await j('POST', '/auth/register', undefined, { name: 'Ana', email, password: 'correct-horse' })
    await j('PUT', '/plan', reg.token, { plan: 'enterprise' })
    const a = await j('POST', '/orgs', reg.token, { name: 'Alpha Works', industry: 'Manufacturing', location: 'P1', timezone: 'UTC' })
    await j('POST', `/orgs/${a.orgId}/assets`, reg.token, { id: 'A-1', name: 'Alpha pump', type: 'Pump', criticality: 'High' })
    const b = await j('POST', '/orgs', reg.token, { name: 'Beta Plant', industry: 'Manufacturing', location: 'P2', timezone: 'UTC' })
    await j('POST', `/orgs/${b.orgId}/assets`, reg.token, { id: 'B-1', name: 'Beta pump', type: 'Pump', criticality: 'High' })
    localStorage.setItem('sentinel.token', reg.token); localStorage.setItem('sentinel.activeOrg', a.orgId)
    return { a: a.orgId as string, b: b.orgId as string }
  }
  const openSwitcher = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Organization' }))
    return screen.findByRole('button', { name: /Beta Plant/ })
  }

  it('switching organization shows the page skeleton until the workspace arrives', async () => {
    const { b } = await twoOrgs(); go('/assets')
    await screen.findByText('Alpha pump'); await settled()
    const release = gate(new RegExp(`/api/orgs/${b}$`))
    fireEvent.click(await openSwitcher())
    await waitFor(() => expect(skeleton()).toBe('org-assets')); expect(branded()).toBe(false)
    act(() => release())
    expect(await screen.findByText('Beta pump')).toBeTruthy(); await settled()
  })

  it('a failed switch clears the skeleton and keeps the current organization on screen', async () => {
    const { b } = await twoOrgs(); go('/assets')
    await screen.findByText('Alpha pump')
    const release = gate(new RegExp(`/api/orgs/${b}$`), true)
    fireEvent.click(await openSwitcher())
    await waitFor(() => expect(skeleton()).toBe('org-assets'))
    act(() => release())
    await settled()
    expect(await screen.findByText('Alpha pump')).toBeTruthy()
  })

  it('a background refresh (window focus) keeps the page and shows no skeleton', async () => {
    const { a } = await twoOrgs(); go('/assets')
    await screen.findByText('Alpha pump'); await settled()
    const release = gate(new RegExp(`/api/orgs/${a}$`))
    act(() => { window.dispatchEvent(new Event('focus')) })
    await new Promise(r => setTimeout(r, 50))
    expect(skeleton()).toBeNull(); expect(branded()).toBe(false); expect(screen.getByText('Alpha pump')).toBeTruthy()
    act(() => release()); await new Promise(r => setTimeout(r, 50))
    expect(skeleton()).toBeNull(); expect(screen.getByText('Alpha pump')).toBeTruthy()
  })
})

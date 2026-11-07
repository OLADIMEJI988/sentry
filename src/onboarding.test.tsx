// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { resolveOnboarding, SETUP_STEPS } from './app/setupProgress'

beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
afterEach(() => { cleanup(); localStorage.clear() })
const go = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const org = { id: 'o' }
const asset = { id: 'P-204' }

describe('resolveOnboarding', () => {
  it('is step 1 with no organization', () => {
    expect(resolveOnboarding({ org: null, assets: [] })).toMatchObject({ active: true, step: 1 })
  })
  it('an organization with no record and no assets resumes at step 2', () => {
    expect(resolveOnboarding({ org, assets: [] })).toMatchObject({ active: true, step: 2 })
  })
  it('an existing workspace that already has assets is never put through onboarding', () => {
    expect(resolveOnboarding({ org, assets: [asset] }).active).toBe(false)
  })
  it('follows the stored step, and holds onboarding open at step 3 while the asset is not registered yet', () => {
    const draft = { name: 'Pump', id: 'P-204', manufacturer: '', model: '', serial: '', location: '', system: '', type: 'Pump', criticality: 'Medium' as const }
    expect(resolveOnboarding({ org, assets: [], record: { step: 3, draft } })).toMatchObject({ active: true, step: 3 })
    expect(resolveOnboarding({ org, assets: [asset], record: { step: 3, draft } })).toMatchObject({ active: true, step: 3 })
  })
  it('steps 4 and 5 need the registered asset, otherwise fall back to the last step that can render', () => {
    expect(resolveOnboarding({ org, assets: [], record: { step: 5 } }).step).toBe(2)
    expect(resolveOnboarding({ org, assets: [asset], record: { step: 5, assetId: 'P-204' } })).toMatchObject({ active: true, step: 5 })
  })
  it('is over once the user finished, whatever else is stored', () => {
    expect(resolveOnboarding({ org, assets: [asset], record: { step: 5, assetId: 'P-204', done: true } }).active).toBe(false)
  })
  it('never shows in the demo workspace', () => {
    expect(resolveOnboarding({ org: null, assets: [], demo: true }).active).toBe(false)
  })
})

describe('Onboarding screen', () => {
  it('shows the step eyebrow, headline, lead and all five steps with step 1 current', async () => {
    go()
    expect(await screen.findByRole('heading', { name: 'Welcome to Sentry' })).toBeTruthy()
    expect(screen.getByText(/Step 1 of 5/)).toBeTruthy()
    expect(screen.getByText(/It takes about two minutes, and you can change everything later\./)).toBeTruthy()
    const steps = within(screen.getByRole('list', { name: 'Setup steps' })).getAllByRole('listitem')
    expect(steps).toHaveLength(SETUP_STEPS.length)
    expect(steps.map(li => li.getAttribute('aria-current'))).toEqual(['step', null, null, null, null])
    for (const s of SETUP_STEPS) { expect(screen.getByText(s.title, { selector: 'div' })).toBeTruthy(); expect(screen.getByText(s.desc)).toBeTruthy() }
  })
  it('keeps every field, the demo link and the sign-in link', async () => {
    go()
    for (const l of ['Your name', 'Organization name', 'Industry', 'Facility / location', 'Timezone']) expect(await screen.findByText(l)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create workspace' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Explore the demo workspace' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Sign in or create an account' }).getAttribute('href')).toBe('/login')
  })
  it('sidebar card shows 1 of 5 and what comes next, with five segments', async () => {
    go()
    const card = await screen.findByRole('group', { name: 'Workspace setup' })
    expect(within(card).getByText('1 of 5')).toBeTruthy()
    expect(within(card).getByText('Next: add your equipment')).toBeTruthy()
    const bar = within(card).getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('1')
    expect(bar.children).toHaveLength(5)
  })
  it('creating the workspace stays on Overview and shows step 2, with no navigation to Assets', async () => {
    go()
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Calder Valley Utilities' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Plant 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('heading', { name: 'Add your first equipment' })).toBeTruthy()
    const card = screen.getByRole('group', { name: 'Workspace setup' })
    expect(within(card).getByText('2 of 5')).toBeTruthy()
    expect(within(card).getByText('Next: configure monitoring')).toBeTruthy()
    expect(within(card).queryByRole('link')).toBeNull()
  })
  it('walks all five steps on Overview, persists across a remount, and ends with the normal dashboard', async () => {
    const view = go()
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Calder Valley Utilities' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Plant 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    // 2 · equipment
    fireEvent.change(await screen.findByLabelText('Asset name'), { target: { value: 'Cooling Pump 01' } })
    fireEvent.change(screen.getByLabelText('Asset ID'), { target: { value: 'P-204' } })
    fireEvent.click(screen.getByRole('button', { name: /Add asset/ }))
    // 3 · monitoring (the asset is registered here)
    expect(await screen.findByRole('heading', { name: 'Configure monitoring' })).toBeTruthy()
    expect(within(screen.getByRole('group', { name: 'Workspace setup' })).getByText('3 of 5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Save monitoring plan/ }))
    // 4 · readings
    expect(await screen.findByRole('heading', { name: 'Record readings' })).toBeTruthy()
    // a refresh does not restart onboarding or lose the step
    view.unmount()
    go()
    expect(await screen.findByRole('heading', { name: 'Record readings' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/^Vibration/), { target: { value: '4.2' } })
    fireEvent.click(screen.getByRole('button', { name: /Submit readings/ }))
    // 5 · analysis
    expect(await screen.findByRole('heading', { name: 'Sentry analyzes' })).toBeTruthy()
    expect(await screen.findByText('Sentry assessment')).toBeTruthy()
    const card = screen.getByRole('group', { name: 'Workspace setup' })
    expect(within(card).getByText('5 of 5')).toBeTruthy()
    expect(within(card).getByText('Setup complete')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Go to Overview/ }))
    expect(await screen.findByRole('heading', { name: 'Facility Overview' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Workspace setup' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Setup steps' })).toBeNull()
  })
  it('rejects an unknown timezone without creating the workspace', async () => {
    go()
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Acme' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Plant' } })
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Mars/Base' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Unknown timezone/)
    expect(screen.queryByRole('heading', { name: 'Add your first equipment' })).toBeNull()
  })
  it('the demo link enters the demo workspace, which has no setup card', async () => {
    go()
    fireEvent.click(await screen.findByRole('button', { name: 'Explore the demo workspace' }))
    expect(await screen.findByText('Exit demo')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Workspace setup' })).toBeNull()
  })
})

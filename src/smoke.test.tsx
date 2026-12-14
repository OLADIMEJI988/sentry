// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { assets } from './data/assets'

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
})
afterEach(() => { cleanup(); localStorage.clear() })
const go = (path: string, mode: 'demo' | 'org' = 'demo') => { if (mode === 'demo') localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'demo' })); return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>) }
// The custom Select (src/components/Select.tsx) is a button + portaled listbox, not a native
// <select>: open it, then click the option by its visible label, instead of fireEvent.change.
const pickOption = async (labelText: string | RegExp, optionText: string | RegExp) => {
  fireEvent.click(screen.getByLabelText(labelText))
  fireEvent.click(await screen.findByRole('option', { name: optionText }))
}
const selectedLabel = (labelText: string | RegExp) => screen.getByLabelText(labelText).textContent

describe('routes render without console errors', () => {
  const routes: [string, string][] = [
    ['/', 'Requires attention'], ['/assets', 'monitored assets'], ['/assets/P-204', 'What changed?'], ['/assets/M-042', 'Low sensor confidence'],
    ['/assets/NOPE', 'Asset not found'], ['/investigations', 'Investigations'], ['/investigations/P-204', 'P-204 Investigation'],
    ['/alerts', 'Low sensor confidence'], ['/maintenance', 'Active work orders'],
  ]
  for (const [path, text] of routes) it(path, async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    go(path)
    expect((await screen.findAllByText(new RegExp(text, 'i'))).length).toBeGreaterThan(0)
    expect(err.mock.calls.map(c => String(c[0]).slice(0, 160))).toEqual([])
    err.mockRestore()
  })
})

describe('interactions', () => {
  it('orders attention list by priority with M-031 first', async () => {
    go('/')
    const ranks = await screen.findAllByText(/Rank \d · score/)
    expect(ranks[0].closest('li')?.textContent).toContain('M-031')
    expect(ranks[1].closest('li')?.textContent).toContain('P-204')
  })
  it('moves alerts between tabs as investigations exist', async () => {
    go('/alerts')
    fireEvent.click(await screen.findByRole('tab', { name: /Investigating/ }))
    expect(screen.getByText('Vibration trend requires investigation')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }))
    expect(screen.getByText(/Pressure deviation returned/)).toBeTruthy()
  })
  it('switches chart range', async () => {
    go('/assets/P-204')
    const b = await screen.findByRole('button', { name: '30D' })
    fireEvent.click(b)
    expect(b.getAttribute('aria-pressed')).toBe('true')
  })
  it('filters assets by search', async () => {
    go('/assets')
    fireEvent.change(await screen.findByPlaceholderText(/Asset ID/), { target: { value: 'primary cooling' } })
    expect(screen.queryByText('G-014')).toBeNull()
    expect(screen.getAllByText('P-204').length).toBeGreaterThan(0)
  })
  it('adds a note, changes status and creates a work order', async () => {
    go('/investigations/P-204')
    fireEvent.change(await screen.findByPlaceholderText('Add investigation note...'), { target: { value: 'Checking bearing vibration.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    expect(screen.getByText('Checking bearing vibration.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Action required' }))
    expect(screen.getByRole('button', { name: 'Action required' }).getAttribute('aria-current')).toBe('step')
    fireEvent.click(screen.getByRole('button', { name: /Create maintenance work order/ }))
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Inspect drive-end bearing.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create work order' }))
    expect(await screen.findByText(/created/, {}, { timeout: 3000 })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('sentinel.investigations.v1')!)[0].notes.length).toBe(1)
  })
})

describe('drawer, outage and fleet pages', () => {
  it('opens the notifications drawer and closes it with Escape', async () => {
    go('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }))
    expect((await screen.findByRole('dialog', { name: 'Notifications' })).textContent).toContain('Low sensor confidence')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 })
  })
  it('shows Telemetry unavailable on T-021 and recovers on retry', async () => {
    go('/assets/T-021')
    expect((await screen.findByRole('alert')).textContent).toContain('Telemetry unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('img', { name: /Vibration telemetry for T-021/ })).toBeTruthy()
  })
  it('renders a generated critical asset without errors and paginates the explorer', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const a = assets.find(x => x.background && x.status === 'critical')!
    go(`/assets/${a.id}`)
    expect((await screen.findAllByText(/Review recommended/i)).length).toBeGreaterThan(0)
    expect(err).not.toHaveBeenCalled(); err.mockRestore(); cleanup()
    go('/assets')
    // 1,248 demo assets at 10 per page = 125 pages, indicator formatted "1 of 125"
    expect(await screen.findByText('1 of 125')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('2 of 125')).toBeTruthy()
  })
})

describe('organization-driven workspace', () => {
  it('starts empty, onboards an org and asset, then analyzes the first reading', async () => {
    go('/', 'org')
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Acme Manufacturing' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Plant 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('heading', { name: 'Add your first equipment' })).toBeTruthy() // onboarding step 2, still on Overview
    expect(screen.queryByText(/1,248|Northfield/)).toBeNull()
    fireEvent.change(await screen.findByLabelText('Asset name'), { target: { value: 'Cooling Pump 01' } })
    fireEvent.change(screen.getByLabelText('Asset ID'), { target: { value: 'P-204' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add asset' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save monitoring plan' }))
    expect(await screen.findByText('Your first reading is ready.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Vibration \(mm\/s\)/), { target: { value: '7.8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit readings' }))
    expect(await screen.findByText('Sentry assessment')).toBeTruthy()
    expect(screen.getAllByText('Investigation recommended').length).toBeGreaterThan(0)
  })
})

describe('maintenance lifecycle for a real organization', () => {
  it('schedules maintenance from a recommendation, pauses and then resumes monitoring', async () => {
    const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
    const an = { status: 'Maintenance recommended', riskLevel: 'Elevated', findings: ['Vibration 7.8 mm/s is above its expected range (0–6.1 mm/s).'], supportingSignals: ['Vibration'], recommendedAction: 'Consider scheduling an inspection.', nextReadingDue: Date.now() + 864e5, dataSufficiency: 'Limited history', analyzedAt: Date.now() }
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [asset], analyses: { 'P-1': an }, maintenance: [], readings: [5.1, 5.6, 7.0, 7.8].map((v, i) => ({ id: String(i), assetId: 'P-1', at: Date.now() - (4 - i) * 864e5, values: { Vibration: v } })) }))
    go('/assets/P-1', 'org')
    expect(await screen.findByRole('img', { name: /Vibration readings for P-1: 4 readings/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule maintenance' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create work order' }))
    await screen.findByLabelText(/Status of Inspection/)
    await pickOption(/Status of Inspection/, 'In progress')
    expect(selectedLabel('Lifecycle')).toBe('Under Maintenance')
    await pickOption(/Status of Inspection/, 'Completed')
    expect(selectedLabel('Lifecycle')).toBe('Active')
    expect(screen.getByText(/Monitoring has resumed/)).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).analyses['P-1'].nextReadingDue).toBeLessThanOrEqual(Date.now())
  })
})

describe('investigations and alerts for a real organization', () => {
  it('derives an alert, opens an investigation, records a note and resolves it', async () => {
    const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
    const an = { status: 'Investigation recommended', riskLevel: 'Elevated', findings: ['Vibration 7.8 mm/s is above its expected range (0–6.1 mm/s).'], supportingSignals: ['Vibration'], recommendedAction: 'Inspect.', nextReadingDue: Date.now() + 864e5, dataSufficiency: 'Limited history', analyzedAt: Date.now() }
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC', ownerName: 'Sam Rivera' }, assets: [asset], analyses: { 'P-1': an }, maintenance: [], investigations: [], readings: [{ id: '1', assetId: 'P-1', at: Date.now(), values: { Vibration: 7.8 } }] }))
    go('/alerts', 'org')
    expect(await screen.findByText('Investigation recommended')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open investigation' }))
    expect(await screen.findByText('P-1 Investigation')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Add investigation note...'), { target: { value: 'Checking bearing.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    expect(screen.getByText('Sam Rivera', { exact: false })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Create maintenance work order/ }))
    await screen.findByLabelText('Priority')
    await pickOption('Priority', 'High')
    fireEvent.click(screen.getByRole('button', { name: 'Create work order' }))
    expect(await screen.findByText('Work order created')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByRole('button', { name: 'Resolved' }))
    const wos = JSON.parse(localStorage.getItem('sentinel.ws.v2')!)
    expect(wos.maintenance[0].priority).toBe('High'); expect(wos.maintenance[0].investigationId).toBe(wos.investigations[0].id)
    const saved = JSON.parse(localStorage.getItem('sentinel.ws.v2')!).investigations[0]
    expect(saved.status).toBe('Resolved'); expect(saved.notes.length).toBe(1)
  })
})

describe('settings and ranges', () => {
  const org = { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC', ownerName: 'Sam Rivera' }
  const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
  const seed = (extra = {}) => localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org, users: [{ id: 'u', name: 'Sam Rivera', role: 'Owner' }], assets: [asset], analyses: {}, maintenance: [], investigations: [], readings: [{ id: '1', assetId: 'P-1', at: Date.now(), values: { Vibration: 7.8 } }], ...extra }))
  it('edits the organization, adds a team member', async () => {
    seed(); go('/settings', 'org')
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'Acme Industrial' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect((await screen.findAllByText('Acme Industrial')).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Member name'), { target: { value: 'Priya Shah' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }))
    expect(screen.getByText('Priya Shah')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete organization' })).toBeTruthy() // local mode: delete, not logout
    expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull() // local mode: not signed in
  })
  it('local mode: Delete organization is the last section, confirms first, then clears the local workspace', async () => {
    seed(); go('/settings', 'org')
    const reset = await screen.findByRole('button', { name: 'Delete organization' })
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
    expect(headings[0]).toBe('Appearance'); expect(headings.at(-1)).toBe('Delete organization') // final item on the page
    // Cancel changes nothing
    fireEvent.click(reset)
    expect(screen.getByRole('dialog', { name: 'Confirm Delete' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).assets.length).toBe(1)
    // Confirm runs the existing workspace reset and returns to initial setup
    fireEvent.click(screen.getByRole('button', { name: 'Delete organization' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete organization' }))
    expect(await screen.findByLabelText('Organization name')).toBeTruthy() // onboarding: no organization any more
    const saved = JSON.parse(localStorage.getItem('sentinel.ws.v2')!)
    expect(saved.org).toBeNull(); expect(saved.assets).toEqual([]); expect(saved.readings).toEqual([]); expect(saved.users).toEqual([])
  })
  it('re-analyzes existing readings when an expected range is edited', async () => {
    seed(); go('/assets/P-1', 'org')
    fireEvent.change(await screen.findByLabelText('Vibration range maximum'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save ranges' }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).analyses['P-1'].status).toBe('Normal'))
  })
})

describe('multiple organizations stay separate', () => {
  it('keeps each organization\'s assets isolated when switching', async () => {
    const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: Date.now() + 864e5, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'a', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [asset] }))
    go('/', 'org')
    expect((await screen.findAllByText('P-1')).length).toBeGreaterThan(0)
    // The switcher is a popover now, and the Free plan allows one organization: upgrade first, then create a second.
    localStorage.setItem('sentinel.plan', 'startup'); cleanup(); go('/', 'org')
    expect((await screen.findAllByText('P-1')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByLabelText('Organization')); fireEvent.click(await screen.findByRole('button', { name: 'New organization' }))
    fireEvent.change(await screen.findByLabelText('Organization name'), { target: { value: 'BlueRock Energy' } })
    fireEvent.change(screen.getByLabelText('Facility / location'), { target: { value: 'Site 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('heading', { name: 'Add your first equipment' })).toBeTruthy()
    expect(screen.queryByText('P-1')).toBeNull()
    fireEvent.click(screen.getByLabelText('Organization')); fireEvent.click(await screen.findByRole('button', { name: 'Acme' }))
    expect((await screen.findAllByText('P-1')).length).toBeGreaterThan(0)
    expect(Object.keys(JSON.parse(localStorage.getItem('sentinel.ws.others')!))).toHaveLength(1)
  })
})

describe('CSV import', () => {
  it('imports readings, reports skipped rows and re-analyzes the asset', async () => {
    const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [asset] }))
    go('/readings', 'org')
    fireEvent.click(await screen.findByText('Import readings (CSV)'))
    fireEvent.change(screen.getByLabelText('Paste CSV'), { target: { value: 'asset_id,date,Vibration\nP-1,2026-09-01,5.1\nP-1,2026-09-02,5.4\nP-1,2026-09-03,6.0\nX-9,2026-09-03,5\nP-1,notadate,5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import readings' }))
    expect(await screen.findByText(/Imported 3 readings for 1 asset\(s\)\. 2 rows skipped/)).toBeTruthy()
    expect(screen.getByText(/Row 6.*unreadable date/)).toBeTruthy()
    const saved = JSON.parse(localStorage.getItem('sentinel.ws.v2')!)
    expect(saved.readings).toHaveLength(3); expect(saved.analyses['P-1'].status).toBe('Monitor')
    fireEvent.change(screen.getByLabelText('Paste CSV'), { target: { value: 'asset_id,date,Vibration\nP-1,2026-09-01,5.1\nP-1,2026-09-02,5.4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import readings' }))
    expect(await screen.findByText(/Imported 0 readings.*2 duplicates ignored/)).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).readings).toHaveLength(3)
  })
})

describe('asset CSV import UI', () => {
  it('imports equipment with type-derived monitoring', async () => {
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' } }))
    go('/assets', 'org')
    fireEvent.click(await screen.findByText('Import assets (CSV)'))
    fireEvent.change(screen.getByLabelText('Paste assets CSV'), { target: { value: 'asset_id,name,type,criticality\nP-1,Pump 1,Pump,Critical\nT-1,Turbine 1,Turbine,Low\nQ-1,Bad,Unknown,Low' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import assets' }))
    expect(await screen.findByText(/Imported 2 assets\. 1 row skipped/)).toBeTruthy()
    const saved = JSON.parse(localStorage.getItem('sentinel.ws.v2')!)
    expect(saved.assets.map((a: { intervalDays: number }) => a.intervalDays)).toEqual([1, 4])
  })
})

describe('default reading time', () => {
  const org = { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }
  const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: 0, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
  it('saves the preference in settings', async () => {
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org, assets: [] }))
    go('/settings', 'org')
    fireEvent.change(await screen.findByLabelText(/Default reading time/), { target: { value: '07:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).org.readingTime).toBe('07:30')
  })
  it('schedules the next reading at the preferred time', async () => {
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { ...org, readingTime: '09:00' }, assets: [asset] }))
    go('/readings/P-1', 'org')
    fireEvent.change(await screen.findByLabelText(/Vibration \(mm\/s\)/), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit readings' }))
    await screen.findByText('Sentry assessment')
    const due = new Date(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).analyses['P-1'].nextReadingDue)
    expect([due.getUTCHours(), due.getUTCMinutes()]).toEqual([9, 0]) // org timezone is UTC
  })
})

describe('timezone validation', () => {
  it('rejects an unknown timezone in settings and keeps the saved one', async () => {
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [] }))
    go('/settings', 'org')
    fireEvent.change(await screen.findByLabelText('Timezone'), { target: { value: 'Mars/Base' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Unknown timezone')
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).org.timezone).toBe('UTC')
  })
})

describe('every organization route renders without React errors', () => {
  const now = Date.now(), org = { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'America/New_York', ownerName: 'Sam Rivera', readingTime: '09:00' }
  const sig = [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }, { name: 'Temperature', unit: '°C', lo: 10, hi: 75 }]
  const asset = (id: string, extra = {}) => ({ id, name: `Pump ${id}`, type: 'Pump', manufacturer: 'Grundfos', model: 'CR', serial: '1', location: 'A', system: 'Cooling', criticality: 'High', lifecycle: 'Active', intervalDays: 2, createdAt: now - 864e5, signals: sig, ...extra })
  const an = (status: string) => ({ status, riskLevel: 'Elevated', findings: ['Vibration 7.8 mm/s is above its expected range (0–6.1 mm/s).'], supportingSignals: ['Vibration'], recommendedAction: 'Inspect.', nextReadingDue: now - 2 * 864e5, dataSufficiency: 'Limited history', analyzedAt: now })
  const populated = {
    mode: 'org', org, users: [{ id: 'u', name: 'Sam Rivera', role: 'Owner' }],
    assets: [asset('P-1'), asset('P-2', { lifecycle: 'Under Maintenance' }), asset('P-3')],
    analyses: { 'P-1': an('Investigation recommended'), 'P-2': an('Normal'), 'P-3': an('Critical') },
    readings: [5.1, 5.6, 7.8].map((v, i) => ({ id: `r${i}`, assetId: 'P-1', at: now - (3 - i) * 864e5, values: { Vibration: v, Temperature: 60 } })),
    investigations: [{ id: 'i1', assetId: 'P-1', title: 'Investigation recommended', status: 'Investigating', startedAt: now, notes: [{ id: 'n', author: 'Sam Rivera', at: now, text: 'Checking.' }] }],
    maintenance: [{ id: 'm1', assetId: 'P-2', title: 'Bearing inspection', status: 'In progress', at: now, priority: 'High', assignee: 'Sam Rivera' }],
  }
  const paths = ['/', '/assets', '/assets/new', '/assets/P-1', '/assets/NOPE', '/readings', '/readings/P-1', '/readings/NOPE', '/investigations', '/investigations/P-1', '/investigations/NOPE', '/alerts', '/maintenance', '/settings']
  for (const [label, state] of [['empty organization', { mode: 'org', org }], ['no organization yet', { mode: 'org' }], ['populated organization', populated]] as const)
    for (const path of paths) it(`${label}: ${path}`, async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      localStorage.setItem('sentinel.ws.v2', JSON.stringify(state))
      go(path, 'org')
      await screen.findAllByRole('heading')
      expect(err.mock.calls.map(c => String(c[0]).slice(0, 200))).toEqual([])
      err.mockRestore()
    })
})

describe('page transitions do not duplicate pages', () => {
  it('mounts the destination page exactly once after navigating', async () => {
    const asset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 3, createdAt: Date.now() + 864e5, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] }
    localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [asset] }))
    go('/', 'org')
    fireEvent.click(await screen.findByRole('link', { name: 'Assets' }))
    await screen.findByText('1 monitored')
    await new Promise(r => setTimeout(r, 400)) // longer than any transition
    expect(screen.getAllByRole('heading', { name: 'Assets' })).toHaveLength(1)
    expect(document.querySelectorAll('main')).toHaveLength(1)
  })
})

describe('local mode: deleting organizations one by one', () => {
  it('keeps the other organizations and switches to one, instead of dropping into setup', async () => {
    const mk = (id: string, name: string) => ({ mode: 'org', org: { id, name, industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, assets: [], readings: [], analyses: {}, users: [], investigations: [], maintenance: [] })
    localStorage.setItem('sentinel.ws.v2', JSON.stringify(mk('a', 'Acme'))); localStorage.setItem('sentinel.ws.others', JSON.stringify({ b: mk('b', 'BlueRock') }))
    go('/settings', 'org')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete organization' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete organization' }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).org.name).toBe('BlueRock'))
    expect(JSON.parse(localStorage.getItem('sentinel.ws.others')!)).toEqual({})
    // the last one can be deleted too (the first delete returned to Overview)
    fireEvent.click(await screen.findByRole('link', { name: 'Settings' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete organization' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete organization' }))
    expect(await screen.findByLabelText('Organization name')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).org).toBeNull()
  })
})

describe('subscription plans', () => {
  const org = { id: 'a', name: 'Acme', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }
  const seedOrg = (extra: object = {}) => localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org, ...extra }))
  it('blocks a second organization on the Free plan and points to Billing', async () => {
    seedOrg(); go('/settings', 'org') // not '/': while setup is showing on Overview the header reads "Set up your workspace"
    await screen.findByLabelText('Organization'); fireEvent.click(screen.getByLabelText('Organization'))
    const dlg = await screen.findByRole('dialog', { name: 'Organizations and plan' })
    expect(within(dlg).queryByRole('button', { name: 'New organization' })).toBeNull()
    expect(within(dlg).getByText(/Free plan limit reached \(1 of 1\)/)).toBeTruthy()
    expect(within(dlg).getAllByText('Free').length).toBeGreaterThan(0)
    fireEvent.click(within(dlg).getByRole('link', { name: 'Upgrade' }))
    expect(await screen.findByRole('heading', { name: 'Billing' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Organizations and plan' })).toBeNull()
  })
  it('lists all four plans with their limits and upgrades from the billing page', async () => {
    seedOrg(); go('/billing', 'org')
    for (const n of ['Free', 'Startup', 'Growth', 'Enterprise']) expect(await screen.findByRole('region', { name: n })).toBeTruthy()
    const startup = screen.getByRole('region', { name: 'Startup' })
    expect(within(startup).getByText('3 organizations')).toBeTruthy(); expect(within(startup).getByText('3 people (owner + 2)')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Free' })).getByText('2 people (owner + 1)')).toBeTruthy()
    fireEvent.click(within(startup).getByRole('button', { name: 'Upgrade to Startup' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Upgrade to Startup' })).getByRole('button', { name: 'Confirm Startup' }))
    expect(await screen.findByText("You're now on the Startup plan.")).toBeTruthy()
    expect(localStorage.getItem('sentinel.plan')).toBe('startup')
  })
  it('allows one extra member on Free and two on Startup (local mode)', async () => {
    seedOrg({ users: [{ id: 'u1', name: 'Owner', role: 'Owner' }] }); go('/settings', 'org')
    const add = async (name: string) => { fireEvent.change(await screen.findByLabelText('Member name'), { target: { value: name } }); fireEvent.click(screen.getByRole('button', { name: 'Add member' })); fireEvent.click(within(await screen.findByRole('dialog', { name: 'Confirm role' })).getByRole('button', { name: 'Assign' })) }
    await add('Sam'); expect(await screen.findByText('Sam')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add member' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Free plan allows 2 people per organization/)).toBeTruthy()
    cleanup(); localStorage.setItem('sentinel.plan', 'startup'); go('/settings', 'org')
    await add('Kay'); expect(await screen.findByText('Kay')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add member' }) as HTMLButtonElement).disabled).toBe(true)
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).users).toHaveLength(3)
  })
  it('refuses a downgrade that would not fit current usage', async () => {
    localStorage.setItem('sentinel.plan', 'startup'); seedOrg({ users: [{ id: 'u1', name: 'Owner', role: 'Owner' }, { id: 'u2', name: 'A', role: 'Viewer' }, { id: 'u3', name: 'B', role: 'Viewer' }] }); go('/billing', 'org')
    fireEvent.click(within(await screen.findByRole('region', { name: 'Free' })).getByRole('button', { name: 'Switch to Free' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm Free' }))
    expect(await screen.findByText(/can't move to Free yet.*3 people and Free allows 2/)).toBeTruthy()
    expect(localStorage.getItem('sentinel.plan')).toBe('startup')
  })
})

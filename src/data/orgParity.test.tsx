// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { analyzeAsset } from './analysis/analyze'
import type { OrgAsset, Reading } from './types'

beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
afterEach(() => { cleanup(); localStorage.clear() })
const D = 864e5, now = Date.now()
const asset = (id: string, system: string, type = 'Pump'): OrgAsset => ({ id, name: `${id} name`, type, manufacturer: '', model: '', serial: '', location: '', system, criticality: 'High', lifecycle: 'Active', intervalDays: 1, createdAt: now - 30 * D, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }, { name: 'Temperature', unit: '°C', lo: 10, hi: 75 }] })
const rd = (id: string, vib: number[]): Reading[] => vib.map((v, i) => ({ id: id + i, assetId: id, at: now - (vib.length - 1 - i) * D / 2, values: { Vibration: v, Temperature: 60 } }))
async function seed(extra: Record<string, unknown> = {}) {
  const assets = [asset('P-1', 'Cooling'), asset('P-2', 'Cooling'), asset('M-1', 'Power', 'Motor'), asset('Z-9', '')]
  const readings = [...rd('P-1', [5, 5, 5, 5, 5, 5, 5.5, 6.3, 7.4]), ...rd('P-2', [5, 5.1, 5, 5.1, 5]), ...rd('M-1', [5, 5, 5, 5, 5])]
  const analyses = Object.fromEntries(await Promise.all(assets.filter(a => readings.some(r => r.assetId === a.id)).map(async a => [a.id, await analyzeAsset(a, readings, now)] as const)))
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Energy', location: 'Site', timezone: 'UTC', ownerName: 'Sam' }, users: [], assets, readings, analyses, investigations: [], maintenance: [], ...extra }))
}
const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const pick = async (label: RegExp | string, option: RegExp | string) => { fireEvent.click(screen.getByLabelText(label)); fireEvent.click(await screen.findByRole('option', { name: option })) }

describe('Facility Overview (organization)', () => {
  it('shows derived context, ranked attention, systems and no demo data', async () => {
    await seed(); go('/')
    expect(await screen.findByRole('heading', { name: 'Facility Overview' })).toBeTruthy()
    expect(screen.getByText(/Last updated/)).toBeTruthy()
    expect(screen.getByText('Attention needed')).toBeTruthy() // derived, not hard-coded "Operational"
    const rank = await screen.findByText(/Rank 1 · score \d+\.\d\d/)
    expect(rank.closest('li')?.textContent).toContain('P-1')
    expect(rank.closest('li')?.textContent).toMatch(/Vibration is \d+% above its baseline/)
    expect(screen.getByRole('link', { name: 'Review P-1' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Monitored assets by system' })).toBeTruthy()
    for (const s of ['Cooling', 'Power', 'Unassigned']) expect(screen.getAllByText(s).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Facility status' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'What changed today' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Northfield|Notfield|1,248/)
  })
  it('keeps the metric card matrix', async () => {
    await seed(); go('/')
    for (const l of ['Assets monitored', 'Readings due', 'Investigation', 'Maintenance recommended', 'High risk / critical']) expect((await screen.findAllByText(l)).length).toBeGreaterThan(0)
  })
  it('workspace search finds assets, systems and nothing from other organizations', async () => {
    await seed(); go('/')
    const box = await screen.findByPlaceholderText(/Search assets, systems/)
    fireEvent.change(box, { target: { value: 'power' } })
    expect(await screen.findByRole('option', { name: /M-1/ })).toBeTruthy()
    fireEvent.change(box, { target: { value: 'northfield' } })
    expect(screen.getByText(/Nothing in this workspace matches/)).toBeTruthy()
  })
})

describe('Assets (organization)', () => {
  it('builds filters from the data, combines them with search, shows trend and clears', async () => {
    await seed(); go('/assets')
    await screen.findByText('4 monitored')
    expect(screen.getByRole('columnheader', { name: /Trend/ })).toBeTruthy()
    expect(screen.getAllByText('Increasing').length).toBe(1)
  })
  it('System dropdown lists the uploaded systems (incl. Unassigned) and filters', async () => {
    await seed(); go('/assets')
    await screen.findByText('4 monitored')
    const sys = screen.getAllByRole('combobox').find(b => b.closest('label')?.textContent?.startsWith('System'))!
    fireEvent.click(sys)
    const opts = (await screen.findAllByRole('option')).map(o => o.textContent)
    expect(opts).toEqual(['All', 'Cooling', 'Power', 'Unassigned'])
    fireEvent.click(screen.getByRole('option', { name: 'Cooling' }))
    expect(screen.getByText('2 match current filters')).toBeTruthy()
    expect(screen.queryByText('M-1')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText(/Asset ID/), { target: { value: 'P-2' } })
    expect(screen.getByText('1 match current filters')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.queryByText(/match current filters/)).toBeNull()
  })
})

describe('Asset detail (organization)', () => {
  it('adds context sections above Readings and keeps the readings chart', async () => {
    await seed(); go('/assets/P-1')
    for (const t of ['Latest signals', "What's changed", 'Why it matters', 'Signal quality', 'Maintenance history', 'Compare signal assets', 'Readings', 'Expected ranges'])
      expect(await screen.findByRole('heading', { name: t })).toBeTruthy()
    expect(screen.getByRole('img', { name: /Vibration readings for P-1: 9 readings/ })).toBeTruthy()
    const heads = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
    expect(heads.indexOf('Why it matters')).toBeLessThan(heads.indexOf('Readings'))
    expect(screen.getByText(/not a failure determination/)).toBeTruthy()
    expect(screen.getByText('No maintenance has been recorded for this asset.')).toBeTruthy()
  })
  it('shows an honest empty state when there is nothing to compare', async () => {
    await seed(); go('/assets/Z-9')
    expect(await screen.findByText(/Record readings for Z-9 to compare/)).toBeTruthy()
    expect(screen.getByText(/No readings yet. Changes appear here/)).toBeTruthy()
  })
})

describe('Alerts Resolved tab', () => {
  it('lists only resolved/closed investigations and keeps Active/Investigating separate', async () => {
    await seed({ investigations: [{ id: 'i1', assetId: 'P-2', title: 'Vibration blip', status: 'Resolved', startedAt: now - D, notes: [] }, { id: 'i2', assetId: 'P-1', title: 'Vibration trend', status: 'Investigating', startedAt: now, notes: [] }] })
    go('/alerts')
    expect(await screen.findByRole('tab', { name: /Resolved\s*1/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Investigating\s*1/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }))
    expect(screen.getByText('Vibration blip: resolved')).toBeTruthy()
    expect(screen.queryByText('Vibration trend: investigating')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: /All/ }))
    expect(screen.getByText('Vibration blip: resolved')).toBeTruthy()
  })
  it('shows an empty state with no resolved alerts', async () => {
    await seed(); go('/alerts')
    fireEvent.click(await screen.findByRole('tab', { name: /Resolved/ }))
    expect(screen.getByText('No resolved alerts')).toBeTruthy()
  })
})

describe('Maintenance categories', () => {
  const maintenance = [{ id: 'm1', assetId: 'P-1', title: 'Bearing check', status: 'Required', at: now, priority: 'High' }, { id: 'm2', assetId: 'P-2', title: 'Old lube', status: 'Completed', at: now - D }]
  it('Completed work: the body is a centering flex box only while empty, so a populated table spans the card like Active work orders', async () => {
    await seed({ maintenance }); go('/maintenance')
    const body = (h: string) => screen.getByRole('heading', { name: h }).closest('section')!.querySelector('table')?.closest('div.overflow-x-auto')!.parentElement as HTMLElement
    await screen.findByRole('heading', { name: 'Completed work' })
    expect(body('Completed work').className).toBe(body('Active work orders').className) // same wrapper classes as the reference table
    expect(body('Completed work').className).not.toMatch(/\bflex\b/)
  })
  it('Completed work: the empty state keeps its centering', async () => {
    await seed({ maintenance: [maintenance[0]] }); go('/maintenance')
    const sec = (await screen.findByRole('heading', { name: 'Completed work' })).closest('section')!
    const empty = within(sec).getByText('No completed work yet.')
    expect(empty.closest('div.flex.items-center.justify-center')).toBeTruthy()
  })
  it('splits records into Active work orders / Completed work and moves them on status change', async () => {
    await seed({ maintenance }); go('/maintenance')
    const active = (await screen.findByRole('heading', { name: 'Active work orders' })).closest('section')!, done = screen.getByRole('heading', { name: 'Completed work' }).closest('section')!
    expect(within(active).getByText('Bearing check')).toBeTruthy(); expect(within(active).queryByText('Old lube')).toBeNull()
    expect(within(done).getByText('Old lube')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Upcoming inspections' })).toBeTruthy()
    await pick(/Status of Bearing check/, 'Completed')
    await waitFor(() => expect(within(screen.getByRole('heading', { name: 'Completed work' }).closest('section')!).getByText('Bearing check')).toBeTruthy())
    expect(within(screen.getByRole('heading', { name: 'Active work orders' }).closest('section')!).getByText('No active work orders.')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('sentinel.ws.v2')!).maintenance[0].status).toBe('Completed')
  })
})

describe('regressions', () => {
  it('Readings page still exists and org switching still offered', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    await seed(); go('/readings')
    expect(await screen.findByRole('heading', { name: 'Reading schedule' })).toBeTruthy()
    expect(screen.getByLabelText('Organization')).toBeTruthy()
    expect(err.mock.calls).toEqual([]); err.mockRestore()
  })
})

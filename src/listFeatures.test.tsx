// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { analyzeAsset } from './analysis/analyze'
import { PAGE_SIZE, usePagination } from './components/Pagination'
import type { MaintenanceRecord, OrgAsset, OrgInvestigation, Reading } from './types'

beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
const setPlatform = (p: string) => Object.defineProperty(navigator, 'platform', { value: p, configurable: true })
beforeEach(() => setPlatform('Win32'))
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks() })

const D = 864e5, now = Date.now()
const asset = (n: number): OrgAsset => ({ id: `P-${String(n).padStart(3, '0')}`, name: `Pump ${n}`, type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: n % 2 ? 'Cooling' : 'Boiler', criticality: 'High', lifecycle: 'Active', intervalDays: 1, createdAt: now - 30 * D, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }] })
const reading = (a: OrgAsset): Reading => ({ id: `r-${a.id}`, assetId: a.id, at: now - D / 2, values: { Vibration: 5 } })

async function seed(n: number, extra: Record<string, unknown> = {}) {
  const assets = Array.from({ length: n }, (_, i) => asset(i + 1))
  const readings = assets.map(reading)
  const analyses = Object.fromEntries(await Promise.all(assets.map(async a => [a.id, await analyzeAsset(a, readings, now)] as const)))
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Oil & Gas', location: 'Site', timezone: 'UTC', ownerName: 'Sam' }, users: [], assets, readings, analyses, investigations: [], maintenance: [], ...extra }))
}
const go = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const rowsOf = () => within(document.querySelector('tbody')!).getAllByRole('row')

describe('usePagination', () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
  it('splits 15 records into 10 + 5', () => {
    const { result } = renderHook(() => usePagination(items(15)))
    expect(PAGE_SIZE).toBe(10)
    expect([result.current.page, result.current.pages, result.current.rows.length]).toEqual([1, 2, 10])
    act(() => result.current.setPage(2))
    expect(result.current.rows).toEqual([11, 12, 13, 14, 15])
  })
  it('is one page for 10 or fewer, and never reports zero pages', () => {
    expect(renderHook(() => usePagination(items(10))).result.current.pages).toBe(1)
    const empty = renderHook(() => usePagination(items(0))).result.current
    expect([empty.pages, empty.page, empty.rows.length]).toEqual([1, 1, 0])
  })
  it('clamps the page when the record count shrinks, so you never land on an empty page', () => {
    const { result, rerender } = renderHook(({ n }) => usePagination(items(n)), { initialProps: { n: 25 } })
    act(() => result.current.setPage(3))
    expect(result.current.rows).toHaveLength(5)
    rerender({ n: 11 })
    expect([result.current.page, result.current.pages, result.current.rows.length]).toEqual([2, 2, 1])
    rerender({ n: 10 })
    expect([result.current.page, result.current.pages, result.current.rows.length]).toEqual([1, 1, 10])
  })
  it('returns to page 1 when the reset key (search / filters / sort / tab) changes', () => {
    const { result, rerender } = renderHook(({ k }) => usePagination(items(35), k), { initialProps: { k: 'a' } })
    act(() => result.current.setPage(4))
    expect(result.current.page).toBe(4)
    rerender({ k: 'b' })
    expect(result.current.page).toBe(1)
  })
})

describe('Pagination on the pages', () => {
  it('Assets: 23 assets -> 10 / 10 / 3, indicator "1 of 3", works with search', async () => {
    await seed(23); go('/assets')
    expect(await screen.findByText('1 of 3')).toBeTruthy()
    expect(rowsOf()).toHaveLength(10)
    expect(screen.getByText('Showing 1–10 of 23')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Previous page' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('2 of 3')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('3 of 3')).toBeTruthy()
    expect(rowsOf()).toHaveLength(3)
    expect((screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement).disabled).toBe(true)
    // searching from page 3 returns to page 1 of the filtered results: P-01x = 10 matches... use "P-02" = P-020..P-023 (4) -> single page, no pager
    fireEvent.change(screen.getByLabelText('Search assets'), { target: { value: 'P-02' } })
    expect(rowsOf()).toHaveLength(4)
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull()
    // a search matching 12 (P-00x + P-01x = 19? use "Pump 1" -> 1,10-19 = 11) paginates again from page 1
    fireEvent.change(screen.getByLabelText('Search assets'), { target: { value: 'Pump 1' } })
    expect(screen.getByText('1 of 2')).toBeTruthy()
    expect(rowsOf()).toHaveLength(10)
  })
  it('Reading schedule: 15 assets -> 10 on page 1 and 5 on page 2', async () => {
    await seed(15); go('/readings')
    expect(await screen.findByText('1 of 2')).toBeTruthy()
    const list = screen.getByRole('navigation', { name: 'Pagination' }).parentElement!.querySelector('ul')!
    expect(list.children).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('2 of 2')).toBeTruthy()
    expect(list.children).toHaveLength(5)
  })
  it('Maintenance: active work orders paginate; 10 or fewer shows no pager', async () => {
    const m = (i: number): MaintenanceRecord => ({ id: `m${i}`, assetId: 'P-001', title: `Task ${i}`, status: 'Required', at: now - i * 1000, priority: 'High', assignee: 'Sam', description: '' } as MaintenanceRecord)
    await seed(2, { maintenance: Array.from({ length: 12 }, (_, i) => m(i + 1)) }); go('/maintenance')
    expect(await screen.findByText('1 of 2')).toBeTruthy()
    expect(rowsOf()).toHaveLength(10)
    cleanup(); localStorage.clear()
    await seed(2, { maintenance: Array.from({ length: 10 }, (_, i) => m(i + 1)) }); go('/maintenance')
    await screen.findByText('Task 1')
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull()
  })
  it('Investigations: 11 records -> 10 + 1', async () => {
    const inv = (i: number): OrgInvestigation => ({ id: `i${i}`, assetId: `P-${String(i).padStart(3, '0')}`, title: `Inv ${i}`, status: 'Detected', startedAt: now - i * 1000, notes: [] })
    await seed(11, { investigations: Array.from({ length: 11 }, (_, i) => inv(i + 1)) }); go('/investigations')
    expect(await screen.findByText('1 of 2')).toBeTruthy()
    expect(screen.getAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/investigations/'))).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/investigations/'))).toHaveLength(1)
  })
})

describe('Choose File button', () => {
  it('uses the shared .file-input style and stays a working file input', async () => {
    await seed(1); go('/readings')
    const input = await screen.findByLabelText('Choose Paste CSV file') as HTMLInputElement
    fireEvent.click(screen.getByText('Import readings (CSV)'))
    expect(input.type).toBe('file')
    expect(input.className).toContain('file-input')
    expect(input.accept).toContain('.csv')
    expect(input.disabled).toBe(false)
  })
})

describe('⌘K / Ctrl+K search shortcut', () => {
  const press = (init: KeyboardEventInit, target: Element | Document = document) => fireEvent.keyDown(target, { key: 'k', ...init })
  const header = () => screen.getByLabelText('Search assets, systems and investigations') as HTMLInputElement

  it('Windows/Linux: Ctrl+K focuses the header search and shows "Ctrl K"', async () => {
    await seed(2); go('/')
    await screen.findByText('Overview', { selector: 'h1,h2,div' }).catch(() => {})
    expect(document.querySelector('kbd')?.textContent).toBe('Ctrl K')
    expect(header().getAttribute('aria-keyshortcuts')).toBe('Control+K')
    press({ ctrlKey: true })
    expect(document.activeElement).toBe(header())
  })
  it('macOS: ⌘K works and shows "⌘K"; Ctrl+K does not', async () => {
    setPlatform('MacIntel')
    await seed(2); go('/')
    await screen.findByLabelText('Search assets, systems and investigations')
    expect(document.querySelector('kbd')?.textContent).toBe('⌘K')
    press({ ctrlKey: true })
    expect(document.activeElement).not.toBe(header())
    press({ metaKey: true })
    expect(document.activeElement).toBe(header())
  })
  it('ignores other combinations (Shift/Alt, plain K)', async () => {
    await seed(2); go('/')
    await screen.findByLabelText('Search assets, systems and investigations')
    press({ ctrlKey: true, shiftKey: true }); press({ ctrlKey: true, altKey: true }); press({})
    expect(document.activeElement).not.toBe(header())
  })
  it('does not fire while typing in another input, textarea or contenteditable', async () => {
    await seed(2); go('/readings')
    fireEvent.click(await screen.findByText('Import readings (CSV)'))
    const ta = screen.getByPlaceholderText(/asset_id,date/) as HTMLTextAreaElement
    ta.focus(); press({ ctrlKey: true }, ta)
    expect(document.activeElement).toBe(ta)
    const ce = document.createElement('div'); ce.setAttribute('contenteditable', 'true'); ce.tabIndex = 0; document.body.appendChild(ce); ce.focus()
    Object.defineProperty(ce, 'isContentEditable', { value: true })
    press({ ctrlKey: true }, ce)
    expect(document.activeElement).toBe(ce)
    ce.remove()
  })
  it('a page-level search takes the shortcut (and the hint) while mounted; the header gets it back after navigating away', async () => {
    await seed(12); go('/assets')
    const pageSearch = await screen.findByLabelText('Search assets') as HTMLInputElement
    expect(document.querySelectorAll('kbd')).toHaveLength(1)
    expect(pageSearch.closest('div.relative')!.querySelector('kbd')).toBeTruthy()
    press({ ctrlKey: true })
    expect(document.activeElement).toBe(pageSearch)
    pageSearch.blur()
    fireEvent.click(screen.getAllByRole('link', { name: /Overview/ })[0])
    await screen.findByLabelText('Search assets, systems and investigations')
    await vi.waitFor(() => expect(document.querySelectorAll('kbd')).toHaveLength(1))
    expect(header().closest('div.relative')!.querySelector('kbd')).toBeTruthy()
    press({ ctrlKey: true })
    expect(document.activeElement).toBe(header())
  })
  it('keeps exactly one document keydown listener and removes it on unmount', async () => {
    const add = vi.spyOn(document, 'addEventListener'), remove = vi.spyOn(document, 'removeEventListener')
    await seed(12); const r = go('/assets')
    await screen.findByLabelText('Search assets')
    const adds = () => add.mock.calls.filter(c => c[0] === 'keydown' && c[1] && (c[1] as Function).name === 'onKeyDown').length
    const removes = () => remove.mock.calls.filter(c => c[0] === 'keydown' && c[1] && (c[1] as Function).name === 'onKeyDown').length
    expect(adds()).toBe(1)
    r.unmount()
    expect(removes()).toBe(adds())
  })
  it('does not fire while a dialog is open', async () => {
    await seed(2); go('/')
    await screen.findByLabelText('Search assets, systems and investigations')
    const dlg = document.createElement('div'); dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); document.body.appendChild(dlg)
    press({ ctrlKey: true })
    expect(document.activeElement).not.toBe(header())
    dlg.remove()
  })
})

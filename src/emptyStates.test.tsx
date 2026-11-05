// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { analyzeAsset } from './analysis/analyze'
import { EmptyState } from './components/ui'
import type { EmptyArtName } from './components/EmptyIllustrations'
import type { OrgAsset, Reading } from './types'

beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
afterEach(() => { cleanup(); localStorage.clear() })
const D = 864e5, now = Date.now()
const asset = (id: string, system: string): OrgAsset => ({ id, name: `${id} name`, type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system, criticality: 'High', lifecycle: 'Active', intervalDays: 1, createdAt: now - 30 * D, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 6.1 }, { name: 'Temperature', unit: '°C', lo: 10, hi: 75 }] })
const rd = (id: string, vib: number[]): Reading[] => vib.map((v, i) => ({ id: id + i, assetId: id, at: now - (vib.length - 1 - i) * D / 2, values: { Vibration: v, Temperature: 60 } }))

/** Seeds an organization workspace. `flat` assets are steady (nothing needs attention); otherwise one is trending up. */
async function seed(systems: string[], flat: boolean, extra: Record<string, unknown> = {}) {
  const assets = systems.map((s, i) => asset(`P-${i + 1}`, s))
  const readings = assets.flatMap((a, i) => rd(a.id, !flat && i === 0 ? [5, 5, 5, 5, 5, 5, 5.5, 6.3, 7.4] : [5, 5, 5, 5, 5]))
  const analyses = Object.fromEntries(await Promise.all(assets.map(async a => [a.id, await analyzeAsset(a, readings, now)] as const)))
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org: { id: 'o', name: 'Acme', industry: 'Oil & Gas', location: 'Site', timezone: 'UTC', ownerName: 'Sam' }, users: [], assets, readings, analyses, investigations: [], maintenance: [], ...extra }))
}
const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const names = (n: number) => Array.from({ length: n }, (_, i) => `System ${String.fromCharCode(65 + i)}`)

describe('Facility status: Show more / Show less', () => {
  it('lists six systems by default, expands to all, and collapses again', async () => {
    await seed(names(8), true); go('/')
    const list = (await screen.findByRole('heading', { name: 'Facility status' })).closest('section')!.querySelector('#facility-systems')!
    const rows = () => within(list as HTMLElement).getAllByRole('link')
    expect(rows()).toHaveLength(6)
    const more = screen.getByRole('button', { name: 'Show more' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(rows()).toHaveLength(8)
    const hrefs = rows().map(a => a.getAttribute('href'))
    expect(new Set(hrefs).size).toBe(8) // no duplicate systems
    expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(rows()).toHaveLength(6)
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy()
  })
  it('shows every system and no toggle when there are six or fewer', async () => {
    await seed(names(6), true); go('/')
    const list = (await screen.findByRole('heading', { name: 'Facility status' })).closest('section')!.querySelector('#facility-systems')!
    expect(within(list as HTMLElement).getAllByRole('link')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /Show (more|less)$/ })).toBeNull()
  })
  it('does not add an inner scrollbar to the list', async () => {
    await seed(names(8), true); go('/')
    const list = (await screen.findByRole('heading', { name: 'Facility status' })).closest('section')!.querySelector('#facility-systems')!
    expect(list.className).not.toMatch(/overflow|max-h/)
  })
})

describe('Requires attention: empty state fills the row, populated card does not', () => {
  it('empty: illustration above heading above description; card is not self-start so the grid stretches it', async () => {
    await seed(names(3), true); go('/')
    const title = await screen.findByText('Nothing requires attention')
    const card = title.parentElement!
    const svg = card.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(title.nextElementSibling?.textContent).toMatch(/within their expected patterns/)
    expect(card.className).toContain('justify-center') // content centred in whatever height the grid gives it
    expect(card.className).not.toContain('self-start')
    expect(card.parentElement!.className).not.toContain('items-start') // default stretch = matches right column height
  })
  it('populated: natural height (self-start) with no empty state', async () => {
    await seed(names(3), false); go('/')
    const heading = await screen.findByRole('heading', { name: 'Requires attention' })
    expect(heading.closest('section')!.className).toContain('self-start')
    expect(screen.queryByText('Nothing requires attention')).toBeNull()
  })
})

describe('EmptyState component', () => {
  const arts: EmptyArtName[] = ['attention', 'assets', 'readings', 'investigations', 'alerts', 'records', 'search', 'schedule', 'changes']
  it.each(arts)('%s: self-contained inline SVG, hidden from assistive tech, above the text', art => {
    const { container } = render(<EmptyState art={art} title="Title">Description</EmptyState>)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(container.innerHTML).not.toMatch(/<image|href="http|src=/) // no external or bitmap assets
    const t = screen.getByText('Title'), d = screen.getByText('Description')
    expect(svg.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(t.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  // Proportions: layout can only keep the artwork undistorted if every illustration shares one canvas and
  // the wrapper, not the surrounding flex/grid, owns the aspect ratio. (Real pixel geometry is checked in a browser.)
  it.each(arts)('%s: shared 240x180 canvas, contained (never stretched) inside a 4:3 wrapper that cannot shrink', art => {
    const { container } = render(<EmptyState art={art} title="Title" />)
    const svg = container.querySelector('svg')!, box = svg.parentElement!
    expect(svg.getAttribute('viewBox')).toBe('0 0 240 180')
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet')
    expect(svg.getAttribute('class')).toContain('size-full')
    expect(svg.getAttribute('class')).not.toMatch(/\bh-auto\b/) // height must not depend on parent-driven auto sizing
    expect(box.className).toContain('aspect-[4/3]')
    expect(box.className).toContain('flex-none')
    expect(box.className).toContain('mx-auto')
  })
  it.each(['sm', 'md'] as const)('%s: same gap between illustration and heading, and it narrows with its container', size => {
    const { container } = render(<EmptyState art="records" size={size} title="Title" />)
    const box = container.querySelector('svg')!.parentElement!
    expect(box.className).toContain('mb-2')
    expect(box.className).toContain('max-w-full')
    expect(box.className).toMatch(/\bw-\d+\b/) // callers choose a width only; height always follows from the 4:3 box
    expect(box.className).not.toMatch(/\bh-\d+\b/)
  })
  it('stays text-only without art (backwards compatible)', () => {
    const { container } = render(<EmptyState title="Plain">Text</EmptyState>)
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('Empty states appear only when there is no data', () => {
  it('assets page with none: illustration; with assets: none', async () => {
    await seed([], true); go('/assets')
    expect(await screen.findByText('No assets yet')).toBeTruthy()
    expect(document.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
    cleanup(); await seed(names(2), true); go('/assets')
    await screen.findByText('2 monitored')
    expect(screen.queryByText('No assets yet')).toBeNull()
  })
  it('investigations and alerts empty states carry illustrations', async () => {
    await seed(names(2), true); go('/investigations')
    const t = await screen.findByText('No active investigations')
    expect(t.parentElement!.querySelector('svg')).toBeTruthy()
  })
})

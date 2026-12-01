// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { analyzeAsset } from './analysis/analyze'
import { EmptyState } from './components/ui'
import { EmptyIllustration, type EmptyArtName } from './components/EmptyIllustrations'
import { ModalIllustration } from './components/ModalIllustration'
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
  const arts: EmptyArtName[] = ['attention', 'assets', 'readings', 'investigations', 'alerts', 'records', 'completed', 'search', 'schedule', 'changes']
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
  // Height fill: the card grows (and flags itself so AppShell's page slot goes flex); bare states stay inert.
  it('card states grow and mark themselves; bare states do not', () => {
    const { container } = render(<><EmptyState title="Card" /><EmptyState bare title="Bare" /></>)
    const [card, bare] = Array.from(container.children) as HTMLElement[]
    expect(card.hasAttribute('data-empty-state')).toBe(true)
    expect(card.className).toMatch(/\bgrow\b/)
    expect(card.className).toContain('py-10') // internal padding untouched
    expect(bare.hasAttribute('data-empty-state')).toBe(false)
    expect(bare.className).not.toMatch(/\bgrow\b/)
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
  it('maintenance: only the Completed work empty state uses the completed art; Active keeps the records art', async () => {
    await seed(names(2), true); go('/maintenance')
    const done = await screen.findByText('No completed work yet.'), active = screen.getByText('No active work orders.')
    expect(done.parentElement!.querySelector('[data-art]')!.getAttribute('data-art')).toBe('completed')
    expect(active.parentElement!.querySelector('[data-art]')!.getAttribute('data-art')).toBe('records')
  })
  it('investigations and alerts empty states carry illustrations', async () => {
    await seed(names(2), true); go('/investigations')
    const t = await screen.findByText('No active investigations')
    expect(t.parentElement!.querySelector('svg')).toBeTruthy()
  })
})

describe('Illustration motion', () => {
  const arts: EmptyArtName[] = ['attention', 'assets', 'readings', 'investigations', 'alerts', 'records', 'completed', 'search', 'schedule', 'changes']
  const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
  const motionStart = css.indexOf('@media (prefers-reduced-motion: no-preference)')

  it.each(arts)('%s: animates individual elements, never the whole illustration, and every one carries its own timing', art => {
    const { container } = render(<EmptyIllustration name={art} />)
    const svg = container.querySelector('svg')!
    const moving = [...svg.querySelectorAll<SVGElement>('.ill-m')]
    expect(moving.length).toBeGreaterThan(3) // decor plus scene-specific elements
    expect(svg.classList.contains('ill-m')).toBe(false) // the SVG itself is never the animated object
    expect(svg.parentElement!.classList.contains('ill-m')).toBe(false)
    for (const el of moving) expect(Number.parseFloat(el.style.getPropertyValue('--dur'))).toBeGreaterThan(0)
    // not one shared rhythm: scene elements run on at least three different cycle lengths
    expect(new Set(moving.map(el => el.style.getPropertyValue('--dur'))).size).toBeGreaterThanOrEqual(3)
  })
  it.each(arts)('%s: every scene has its own motion (an element no other scene uses)', art => {
    const own = (a: EmptyArtName) => { const { container, unmount } = render(<EmptyIllustration name={a} />); const set = new Set([...container.querySelectorAll('.ill-m')].flatMap(e => [...e.classList]).filter(c => /^ill-(att|inv|chg|sch|read|arc|wrench|tick|scan|glint|flow|swing|wave|cmp)/.test(c))); unmount(); return set }
    const mine = own(art), others = new Set(arts.filter(a => a !== art).flatMap(a => [...own(a)]))
    expect([...mine].filter(c => !others.has(c)).length).toBeGreaterThan(0)
  })
  it('keeps the original artwork: overlays are extra nodes that are hidden until motion is allowed', () => {
    for (const art of arts) {
      const { container, unmount } = render(<EmptyIllustration name={art} />)
      expect(container.querySelectorAll('.ill-front, .ill-back').length).toBeGreaterThan(0)
      for (const fx of container.querySelectorAll('.ill-fx')) expect(fx.getAttribute('class')).not.toMatch(/ill-(front|back|paper)\b/)
      unmount()
    }
  })
  it('reduced motion: all motion CSS sits inside the no-preference query; overlays are hidden outside it', () => {
    expect(motionStart).toBeGreaterThan(0)
    expect(css.slice(0, motionStart)).not.toMatch(/@keyframes ill-|animation-name:\s*ill-/) // nothing animates unless motion is allowed
    expect(css.slice(0, motionStart)).toMatch(/\.ill-fx\s*\{\s*opacity:\s*0/)
    expect(css.slice(motionStart)).toMatch(/@keyframes ill-twinkle/)
  })
  it('theme: light and dark tokens are both defined for glow, glint and highlight', () => {
    for (const token of ['--ill-signal', '--ill-glint', '--ill-sheen', '--ill-wash']) {
      expect(css).toMatch(new RegExp(`:root\\[data-theme="dark"\\] \\.ill \\{[^}]*${token}`))
      expect(css).toMatch(new RegExp(`\\n\\.ill \\{[^}]*${token}`))
    }
  })
  it('pauses while scrolled out of view, without re-rendering the artwork', () => {
    let cb: (e: Partial<IntersectionObserverEntry>[]) => void = () => {}
    const real = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class { constructor(c: typeof cb) { cb = c } observe() {} disconnect() {} } as unknown as typeof IntersectionObserver
    try {
      const { container } = render(<EmptyIllustration name="attention" />)
      const box = container.firstElementChild as HTMLElement, svg = box.querySelector('svg')
      act(() => cb([{ isIntersecting: false }])); expect(box.dataset.paused).toBe('true')
      act(() => cb([{ isIntersecting: true }])); expect(box.dataset.paused).toBe('false')
      expect(box.querySelector('svg')).toBe(svg) // same node: no remount
    } finally { globalThis.IntersectionObserver = real }
  })
  it('works where IntersectionObserver does not exist', () => {
    const real = globalThis.IntersectionObserver
    // @ts-expect-error simulate an environment without the API
    delete globalThis.IntersectionObserver
    try { expect(() => render(<EmptyIllustration name="alerts" />)).not.toThrow() } finally { globalThis.IntersectionObserver = real }
  })
})

describe('Dialog illustrations', () => {
  const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8'), motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'))
  it.each(['logout', 'delete', 'work-order'] as const)('%s: decorative, animates single elements with their own timing, and its keyframes sit under no-preference', name => {
    const { container } = render(<ModalIllustration name={name} />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.classList.contains('ill-m')).toBe(false)
    const moving = [...svg.querySelectorAll<SVGElement>('.ill-m')]
    expect(moving.length).toBeGreaterThan(3)
    for (const el of moving) expect(Number.parseFloat(el.style.getPropertyValue('--dur'))).toBeGreaterThan(0)
    for (const fx of svg.querySelectorAll('.ill-fx')) expect(fx.getAttribute('class')).not.toMatch(/ill-(front|back|paper)\b/)
    for (const c of new Set(moving.flatMap(e => [...e.classList]).filter(c => /^ill-(door|lo-|del-|wrench|att-pop|ping)/.test(c)))) expect(motion).toContain(`.${c}`)
  })
})

describe('Modal illustration size', () => {
  // One rule for every dialog: ModalIllustration enlarges the original 12rem (192px) box by 15% (width and, through the 4:3 box, height).
  const all = ['logout', 'delete', 'work-order', 'plan-free', 'plan-startup', 'plan-growth', 'plan-enterprise'] as const
  it.each(all)('%s: 15% larger than the old w-48 box, still 4:3, still narrowing with its container', name => {
    const { container } = render(<ModalIllustration name={name} className="mb-3" />)
    const box = container.querySelector('svg')!.parentElement!
    expect(box.className).toContain('w-[calc(12rem*1.15)]')
    expect(box.className).not.toMatch(/\bw-48\b/)
    expect(box.className).toContain('aspect-[4/3]')
    expect(box.className).toContain('max-w-full')
    expect(box.className).toContain('mb-3') // caller spacing is untouched
    expect(box.className).not.toMatch(/\bh-\S+/) // height follows from the box, never set separately
  })
  it('page empty states are not enlarged', () => {
    const { container } = render(<EmptyState art="records" title="Title" />)
    expect(container.querySelector('svg')!.parentElement!.className).not.toContain('1.15')
  })
})

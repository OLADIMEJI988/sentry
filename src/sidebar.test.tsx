// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { syncSidebarFromStorage } from './hooks/useSidebar'

// Viewport width drives matchMedia: min-width queries (md = 48rem, lg = 64rem) are answered from it.
let width = 1440
const listeners = new Set<() => void>()
beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  window.matchMedia = ((q: string) => {
    const min = /min-width:\s*(\d+)rem/.exec(q)
    return {
      get matches() { return min ? width >= Number(min[1]) * 16 : false },
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    }
  }) as unknown as typeof window.matchMedia
})
afterEach(() => { cleanup(); localStorage.clear(); syncSidebarFromStorage(); width = 1440 })

const open = () => {
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'demo' }))
  return render(<MemoryRouter initialEntries={['/assets']}><App /></MemoryRouter>)
}
const nav = () => screen.getByRole('navigation', { name: 'Primary' })
const labels = () => within(nav()).getAllByRole('link').map(a => a.textContent?.replace(/[\d,+]+$/, '').trim())

describe('collapsible sidebar', () => {
  it('starts expanded, minimizes to the icon rail, and expands again, keeping order, route and active item', () => {
    open()
    const before = labels()
    expect(screen.getByRole('complementary', { hidden: true }).hasAttribute('data-rail')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Minimize sidebar' }))
    expect(document.getElementById('sidebar')!.hasAttribute('data-rail')).toBe(true)
    expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
    expect(labels()).toEqual(before) // same destinations, same order, labels stay as accessible names
    expect(within(nav()).getByRole('link', { name: /Assets/ }).getAttribute('aria-current')).toBe('page')
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(document.getElementById('sidebar')!.hasAttribute('data-rail')).toBe(false)
    expect(within(nav()).getByRole('link', { name: /Assets/ }).getAttribute('aria-current')).toBe('page')
  })

  it('persists the choice and restores it on the next load', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Minimize sidebar' }))
    expect(localStorage.getItem('sentinel.sidebar')).toBe('collapsed')
    cleanup(); syncSidebarFromStorage()
    open()
    expect(document.getElementById('sidebar')!.hasAttribute('data-rail')).toBe(true)
  })

  it('shows each item\'s own label in a tooltip on hover/leave, only while minimized', () => {
    open()
    const link = () => within(nav()).getByRole('link', { name: /Investigations/ })
    fireEvent.mouseEnter(link().parentElement!)
    expect(screen.queryByRole('tooltip')).toBeNull() // expanded: labels are visible, no tooltip
    fireEvent.mouseLeave(link().parentElement!)
    fireEvent.click(screen.getByRole('button', { name: 'Minimize sidebar' }))
    for (const a of within(nav()).getAllByRole('link')) {
      const name = a.textContent!.replace(/[\d,+]+$/, '').trim()
      fireEvent.mouseEnter(a.parentElement!)
      expect(screen.getByRole('tooltip').textContent).toBe(name)
      fireEvent.mouseLeave(a.parentElement!)
      expect(screen.queryByRole('tooltip')).toBeNull()
    }
  })

  it('tablet width is always the rail with no toggle; phone drawer is untouched', () => {
    width = 800
    open()
    expect(document.getElementById('sidebar')!.hasAttribute('data-rail')).toBe(true)
    expect(screen.queryByRole('button', { name: /sidebar/ })).toBeNull()
  })
})

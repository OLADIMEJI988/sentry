// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { syncSidebarFromStorage } from './hooks/useSidebar'

beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
afterEach(() => { cleanup(); localStorage.clear(); syncSidebarFromStorage() })

const D = 864e5, now = Date.now()
const asset = { id: 'P-1', name: 'Pump one', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: 'Cooling', criticality: 'High', lifecycle: 'Active', intervalDays: 1, createdAt: now - 30 * D, signals: [{ name: 'Vibration', unit: 'mm/s', lo: 1, hi: 8 }] }
const org = { id: 'o', name: 'Acme', industry: 'Energy', location: 'Site', timezone: 'UTC', ownerName: 'Sam' }
const open = async () => {
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode: 'org', org, users: [], assets: [asset], readings: [], analyses: {}, maintenance: [], investigations: [] }))
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  await screen.findByRole('button', { name: 'Minimize sidebar' })
}
const thumb = () => document.querySelector<HTMLElement>('[role=radiogroup][aria-label=Theme] [data-slide]')!
/** The thumb is gliding when it carries a transform transition; held or freshly placed it carries none. */
const gliding = () => thumb().style.transition.includes('transform')

describe('sidebar theme thumb across minimise / expand', () => {
  it('is held (no glide) from the very render that changes the layout, in both directions, then glides again for real selections', async () => {
    await open()
    await waitFor(() => expect(gliding()).toBe(true)) // placed, slide enabled
    fireEvent.click(screen.getByRole('button', { name: 'Minimize sidebar' }))
    expect(gliding()).toBe(false) // same commit: nothing is animating toward the new layout
    await waitFor(() => expect(gliding()).toBe(true), { timeout: 1500 }) // released once the 200ms resize is over
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(gliding()).toBe(false)
    await waitFor(() => expect(gliding()).toBe(true), { timeout: 1500 })
    // A real selection change still glides.
    fireEvent.click(screen.getByRole('radio', { name: 'Light theme' }))
    expect(gliding()).toBe(true)
  })

  it('stays held through rapid repeated toggling and releases only after the last one settles', async () => {
    await open()
    await waitFor(() => expect(gliding()).toBe(true))
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole('button', { name: /(Minimize|Expand) sidebar/ }))
      expect(gliding()).toBe(false)
      await act(() => new Promise(r => setTimeout(r, 90))) // faster than the 200ms transition
      expect(gliding()).toBe(false)
    }
    await waitFor(() => expect(gliding()).toBe(true), { timeout: 1500 })
  })

  it('does not hold it just because the app mounted or a different page opened', async () => {
    await open(); await waitFor(() => expect(gliding()).toBe(true))
    fireEvent.click(screen.getByRole('link', { name: /Assets/ }))
    await screen.findByRole('heading', { name: 'Assets' })
    expect(gliding()).toBe(true)
  })

  it('the active nav row has the same vertical box in both states, for a non-first item too', async () => {
    await open()
    fireEvent.click(screen.getByRole('link', { name: /Readings/ }))
    await screen.findByRole('heading', { name: /Readings|reading/i })
    const row = () => document.querySelector<HTMLElement>('nav[aria-label=Primary] a[aria-current=page]')!
    const nav = () => document.querySelector<HTMLElement>('nav[aria-label=Primary]')!
    const box = () => ({ h: /\bh-9\b/.test(row().className), pad: /\bpy-3\b|\bp-3\b/.test(nav().className), gap: /\bspace-y-1\.5\b/.test(nav().className) })
    const expanded = box()
    fireEvent.click(screen.getByRole('button', { name: 'Minimize sidebar' }))
    const rail = box()
    expect(expanded).toEqual({ h: true, pad: true, gap: true }); expect(rail).toEqual(expanded)
  })
})

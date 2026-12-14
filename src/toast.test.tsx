// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ToastProvider, toastDuration, useToast, type ToastApi } from './components/Toast'

let api: ToastApi
const Grab = () => { api = useToast(); return null }
const mount = () => render(<ToastProvider><div id="page" style={{ height: 4000 }}>page</div><Grab /></ToastProvider>)
const viewport = () => document.querySelector('[aria-label="Toast messages"]') as HTMLElement
beforeAll(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver })
afterEach(() => cleanup())

describe('toast notifications', () => {
  it('floats in a fixed, top-right overlay outside the page, above modals (z-50), and takes no space in the page', () => {
    const { container } = mount()
    act(() => { api.success('Saved') })
    const v = viewport()
    expect(v.className).toMatch(/\bfixed\b/); expect(v.className).toMatch(/top-\[4\.5rem\]/); expect(v.className).toMatch(/sm:right-5/); expect(v.className).toMatch(/z-\[100\]/)
    expect(v.className).toMatch(/pointer-events-none/) // the empty overlay never blocks clicks
    expect(container.contains(v)).toBe(false) // portalled to <body>: not part of the page layout
    expect(container.querySelector('#page')!.nextSibling).toBeNull()
  })
  it('uses one border colour (#5c5c63) for every type on the neutral surface (no tinted fill) and gives each type an accessible role', () => {
    mount()
    act(() => { api.success('a'); api.error('b'); api.warning('c'); api.info('d') })
    const el = (t: string) => screen.getByText(t).closest('[role]') as HTMLElement
    for (const t of ['a', 'b', 'c', 'd']) { expect(el(t).className).toMatch(/border-\[#5c5c63\]/); expect(el(t).className).toMatch(/\bbg-bg\b/); expect(el(t).className).not.toMatch(/-surface/) }
    expect(el('a').getAttribute('role')).toBe('status'); expect(el('b').getAttribute('role')).toBe('alert'); expect(el('c').getAttribute('role')).toBe('alert')
  })
  it('sizes each toast to its content and keeps the message on one line', () => {
    mount()
    act(() => { api.info('A fairly long message that should never wrap onto a second line') })
    const card = screen.getByText(/fairly long message/).closest('[role]') as HTMLElement
    expect(card.className).toMatch(/\bw-max\b/)
    expect(screen.getByText(/fairly long message/).parentElement!.className).toMatch(/whitespace-nowrap/)
    expect(viewport().className).not.toMatch(/\bsm:w-96\b/)
  })
  it('stacks several toasts in order without overlap, and collapses an identical repeat into one', () => {
    mount()
    act(() => { api.info('first'); api.info('second'); api.error('third'); api.error('third'); api.error('third') })
    const items = within(viewport()).getAllByText(/first|second|third/).map(n => n.textContent)
    expect(items).toEqual(['first', 'second', 'third'])
    expect(viewport().className).toMatch(/flex-col/); expect(viewport().className).toMatch(/gap-2/)
  })
  it('auto-dismisses informational toasts, quickly enough to be short but long enough to read', async () => {
    mount()
    act(() => { api.success('Saved', { duration: 250 }) })
    expect(screen.getByText('Saved')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Saved')).toBeNull(), { timeout: 3000 })
    expect(toastDuration('success', 'Saved')).toBeGreaterThanOrEqual(3500); expect(toastDuration('success', 'Saved')).toBeLessThan(5000)
    expect(toastDuration('error', 'x'.repeat(500))).toBe(9000) // never longer than 9 s
    expect(toastDuration('error', 'Your role (Viewer) cannot change maintenance status')).toBeGreaterThan(toastDuration('success', 'Saved'))
  })
  it('keeps action-required toasts until the user acts, and never runs a dismiss timer for them', async () => {
    vi.useFakeTimers()
    try {
      mount(); const onClick = vi.fn()
      act(() => { api.show({ tone: 'error', message: 'Incorrect email or password', action: { label: 'Reset Password', onClick } }) })
      act(() => { vi.advanceTimersByTime(10 * 60_000) }) // ten minutes
      expect(screen.getByText('Incorrect email or password')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))
      expect(onClick).toHaveBeenCalledTimes(1)
    } finally { vi.useRealTimers() }
    await waitFor(() => expect(screen.queryByText('Incorrect email or password')).toBeNull(), { timeout: 3000 })
  })
  it('can be dismissed explicitly, and an id updates a toast in place instead of stacking', async () => {
    mount()
    act(() => { api.show({ id: 'x', tone: 'error', message: 'v1', persistent: true }); api.show({ id: 'x', tone: 'success', message: 'v2', persistent: true }) })
    expect(screen.queryByText('v1')).toBeNull(); expect(screen.getAllByText('v2')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    await waitFor(() => expect(screen.queryByText('v2')).toBeNull(), { timeout: 3000 })
  })
  it('stays on screen across a route change because the provider sits above the routes', () => {
    const { rerender } = mount()
    act(() => { api.show({ tone: 'warning', message: 'still here', persistent: true }) })
    rerender(<ToastProvider><div id="other-page">another page</div><Grab /></ToastProvider>)
    expect(screen.getByText('still here')).toBeTruthy()
  })
})

// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { TABLET_UP } from './hooks/useIsMobile'

let wide = false
const listeners = new Set<() => void>()
beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  window.matchMedia = ((q: string) => ({
    get matches() { return q === TABLET_UP && wide },
    addEventListener: (_: string, f: () => void) => { if (q === TABLET_UP) listeners.add(f) },
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  })) as unknown as typeof window.matchMedia
})
afterEach(() => { cleanup(); localStorage.clear(); wide = false })

const go = (path: string, mode: 'demo' | 'org') => {
  localStorage.setItem('sentinel.ws.v2', JSON.stringify({ mode }))
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}
const resize = (isWide: boolean) => act(() => { wide = isWide; listeners.forEach(f => f()) })
const headline = () => screen.queryByRole('heading', { name: 'Big insights need a bigger screen.' })

describe('mobile restriction', () => {
  const paths = ['/', '/assets', '/assets/new', '/assets/P-204', '/readings', '/readings/P-204', '/investigations',
    '/investigations/P-204', '/alerts', '/maintenance', '/settings', '/billing', '/login', '/nope']
  for (const mode of ['demo', 'org'] as const)
    it(`replaces every route below md (${mode})`, () => {
      for (const path of paths) {
        go(path, mode)
        expect(headline(), path).toBeTruthy()
        expect(screen.queryByRole('navigation'), path).toBeNull()
        cleanup()
      }
    })

  it('follows window resizing both ways', () => {
    go('/', 'demo')
    resize(true)
    expect(headline()).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeTruthy()
    resize(false)
    expect(headline()).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})

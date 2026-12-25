// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GoogleButton } from './components/GoogleButton'
import { ToastProvider } from './components/Toast'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const show = () => render(<MemoryRouter><ToastProvider><GoogleButton /></ToastProvider></MemoryRouter>)

describe('Continue with Google button', () => {
  it('blocks repeat clicks while connecting', () => {
    const fetch = vi.fn(() => new Promise<Response>(() => undefined)); vi.stubGlobal('fetch', fetch)
    show()
    const b = screen.getByRole('button', { name: /continue with google/i })
    fireEvent.click(b); fireEvent.click(b)
    expect((b as HTMLButtonElement).disabled).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('says so and recovers when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
    show()
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }))
    expect(await screen.findByText(/we ran into an issue on our end/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: /continue with google/i }) as HTMLButtonElement).disabled).toBe(false)
  })
})

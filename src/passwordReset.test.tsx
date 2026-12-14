// @vitest-environment jsdom
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { setApiBase } from './api/client'
import { createApp } from '../server/app'
import { Store } from '../server/store'

let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const srv = createApp(new Store(null), { inAppReset: true }).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear() })
const go = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const post = async (path: string, body: object, token?: string) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as Record<string, any> } }
const register = async (email: string) => (await post('/api/auth/register', { name: 'Pat', email, password: 'old-password' })).body.token as string
const signedIn = async (email: string) => { const t = await register(email); await post('/api/orgs', { name: 'Reset Co', industry: 'Manufacturing', location: 'Plant', timezone: 'UTC' }, t); localStorage.setItem('sentinel.token', t); return t }

describe('password reset, signed out', () => {
  it('offers Reset Password on the incorrect-password notice, prefills the email, and really changes the password', async () => {
    await register('out@acme.test')
    go('/login')
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'out@acme.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    const notice = await screen.findByRole('alert'); expect(notice.textContent).toMatch(/Incorrect email or password/)
    expect(notice.closest('[aria-label="Toast messages"]')).toBeTruthy() // a fixed toast overlay, not part of the page
    fireEvent.click(within(notice).getByRole('button', { name: 'Reset Password' }))
    expect(await screen.findByRole('heading', { name: 'Reset your password' })).toBeTruthy() // same page: no navigation
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('out@acme.test')
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))
    expect((await screen.findByText(/at least 8 characters\./, { selector: '[role=alert]' }))).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'brand-new-pw' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different-pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))
    expect(await screen.findByText("Passwords don't match.")).toBeTruthy()
    expect((await post('/api/auth/login', { email: 'out@acme.test', password: 'old-password' })).status).toBe(200) // nothing was sent yet
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'brand-new-pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }))
    expect(await screen.findByText(/Password reset successful/)).toBeTruthy() // shown as a toast
    expect(await screen.findByRole('heading', { name: 'Sign in to Sentry' })).toBeTruthy() // back on Sign In, with the email kept
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('out@acme.test')
    expect((await post('/api/auth/login', { email: 'out@acme.test', password: 'old-password' })).status).toBe(401)
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'brand-new-pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(localStorage.getItem('sentinel.token')).toBeTruthy())
  })
})

describe('password reset, signed in', () => {
  it('confirms, checks the current password, saves, counts down 5 to 1 and then signs out', async () => {
    const old = await signedIn('in@acme.test')
    go('/settings')
    fireEvent.click(await screen.findByRole('button', { name: 'Reset Password' }))
    const dlg = await screen.findByRole('dialog', { name: 'Reset Password' })
    expect(dlg.querySelector('[data-art="reset-password"]')).toBeTruthy()
    fireEvent.click(within(dlg).getByRole('button', { name: 'Reset Password' }))
    fireEvent.change(await within(dlg).findByLabelText('Current password'), { target: { value: 'not-it-at-all' } })
    fireEvent.change(within(dlg).getByLabelText('New password'), { target: { value: 'brand-new-pw' } })
    fireEvent.change(within(dlg).getByLabelText('Confirm new password'), { target: { value: 'brand-new-pw' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Reset Password' }))
    expect(await within(dlg).findByText('Current password is incorrect')).toBeTruthy() // checked by the server
    expect(localStorage.getItem('sentinel.token')).toBe(old) // and still signed in
    fireEvent.change(within(dlg).getByLabelText('Current password'), { target: { value: 'old-password' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Reset Password' }))
    expect(await screen.findByText('Password reset successful')).toBeTruthy()
    expect((await post('/api/auth/login', { email: 'in@acme.test', password: 'brand-new-pw' })).status).toBe(200) // already saved when the notice shows
    expect(screen.getByText(/required to sign in to Sentry/)).toBeTruthy()
    expect(screen.getByText('Redirecting in 5...')).toBeTruthy()
    expect(localStorage.getItem('sentinel.token')).toBe(old) // not logged out early
    expect(screen.getByRole('dialog').querySelector('[data-art="reset-success"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull() // the notice cannot be dismissed
    expect(await screen.findByText('Redirecting in 2...', {}, { timeout: 4500 })).toBeTruthy()
    expect(await screen.findByText('Redirecting in 1...', {}, { timeout: 2500 })).toBeTruthy()
    expect(localStorage.getItem('sentinel.token')).toBe(old)
    await waitFor(() => expect(localStorage.getItem('sentinel.token')).toBeNull(), { timeout: 2500 })
    expect(await screen.findByRole('heading', { name: 'Sign in to Sentry' })).toBeTruthy()
    expect((await post('/api/auth/change-password', { currentPassword: 'brand-new-pw', newPassword: 'x-another-one' }, old)).status).toBe(401) // the old session is dead server-side too
  }, 20000)
})

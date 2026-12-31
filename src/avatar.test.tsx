// @vitest-environment jsdom
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './app/App'
import { setApiBase } from './api/client'
import { createApp } from '../server/app'
import { Store } from '../server/store'

const photo = 'https://lh3.googleusercontent.com/a/ada'
const store = new Store(null)
let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const srv = createApp(store).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear() })

const send = async (path: string, body: object, token?: string) => (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json() as Promise<any>
/** A signed-in account with a workspace. `picture` is what a verified Google sign-in would have saved on it. */
async function open(email: string, picture?: string) {
  const reg = await send('/api/auth/register', { name: 'Ada', email, password: 'correct-horse' })
  await send('/api/orgs', { name: 'Acme', industry: 'Energy', location: 'Site', timezone: 'UTC' }, reg.token)
  if (picture) Object.assign(store.db.users.find(u => u.email === email)!, { googleSub: `sub-${email}`, googlePicture: picture })
  localStorage.setItem('sentinel.token', reg.token)
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Add your first equipment' })
}
const photos = () => document.querySelectorAll<HTMLImageElement>(`#sidebar img[src="${photo}"]`)

describe('sidebar avatar', () => {
  it('shows the saved Google picture to a password-signed-in user, without sending a referrer', async () => {
    await open('google@acme.test', photo)
    await waitFor(() => expect(photos()).toHaveLength(1))
    expect(photos()[0].getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('is unchanged for a password-only user', async () => {
    await open('password@acme.test')
    expect(document.querySelector('#sidebar .size-avatar svg')).toBeTruthy()
    expect(document.querySelector('#sidebar .size-avatar img')).toBeNull()
  })

  it('falls back to the organization mark when the picture cannot be loaded', async () => {
    await open('broken@acme.test', photo)
    await waitFor(() => expect(photos()).toHaveLength(1))
    fireEvent.error(photos()[0])
    expect(photos()).toHaveLength(0)
    expect(document.querySelector('#sidebar .size-avatar svg')).toBeTruthy()
  })
})

import crypto from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { OAuth2Client } from 'google-auth-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app'
import { createGoogleProvider, googleConfig, type GoogleConfig, type GoogleIdentity } from './google'
import type { Persistence } from './store'
import { freshStore } from './testStore'

const config: GoogleConfig = { clientId: 'client-1', clientSecret: 'secret-1', redirectUri: 'http://localhost:5173/api/auth/google/callback', webUrl: 'http://localhost:5173' }
const sha = (v: string) => crypto.createHash('sha256').update(v).digest('base64url')
const person = (email: string, sub = `sub-${email}`): GoogleIdentity => ({ sub, email, name: 'Ada Obi', picture: 'https://example.com/a.png' })

let server: Server, base: string, store: Persistence, next: GoogleIdentity | Error
beforeEach(async () => {
  store = await freshStore()
  const app = createApp(store, { google: { config, provider: { authUrl: p => `https://accounts.google.com/x?state=${p.state}`, identify: async () => { if (next instanceof Error) throw next; return next } } } })
  server = app.listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
})
afterEach(async () => { server.close(); await store.close?.() })

const post = async (path: string, body: object, token?: string) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: (await r.json()) as any }
}
const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers, redirect: 'manual' })
async function start(verifier = crypto.randomBytes(32).toString('base64url')) {
  const r = await get(`/auth/google/start?challenge=${sha(verifier)}`)
  return { verifier, state: new URL(r.headers.get('location')!).searchParams.get('state')!, cookie: r.headers.get('set-cookie')!.split(';')[0] }
}
/** Start and come back from Google: returns where the server sends the browser. */
async function back(query = 'code=abc') {
  const s = await start()
  const r = await get(`/auth/google/callback?state=${s.state}&${query}`, { cookie: s.cookie })
  const to = new URL(r.headers.get('location')!), h = new URLSearchParams(to.hash.slice(1))
  return { ...s, path: to.pathname, code: h.get('google_code')!, error: h.get('google_error') }
}
const google = async (who: GoogleIdentity) => { next = who; const b = await back(); return { ...b, out: await post('/auth/google/exchange', { code: b.code, verifier: b.verifier }) } }
const register = (email: string) => post('/auth/register', { name: 'Existing', email, password: 'correct-horse-1' })

describe('Continue with Google', () => {
  it('creates an account once, with no workspace, and recognises it next time by sub', async () => {
    const first = await google(person('new@gmail.com'))
    expect(first.path).toBe('/')
    expect(first.out.body).toMatchObject({ user: { email: 'new@gmail.com', name: 'Ada Obi' }, memberships: [] })
    expect((await get('/me', { authorization: `Bearer ${first.out.body.token}` })).status).toBe(200)
    // Same Google account, new email address at Google: still the same Sentry account.
    const again = await google(person('renamed@gmail.com', 'sub-new@gmail.com'))
    expect(again.out.body.user.id).toBe(first.out.body.user.id)
    expect(store.db.users).toHaveLength(1)
    expect(Object.keys(store.db.orgs)).toHaveLength(0)
  })

  it('links a password account only after its password, keeping id, workspace, role and password sign-in', async () => {
    const reg = await register('owner@gmail.com')
    const org = await post('/orgs', { name: 'Plant', industry: 'Manufacturing', location: 'Lagos', timezone: 'Africa/Lagos' }, reg.body.token)
    expect(org.status).toBe(200)
    const before = { ...store.db.users[0] }
    const g = await google(person('owner@gmail.com'))
    expect(g.path).toBe('/login')
    expect(g.out.body).toEqual({ linkRequired: true, email: 'owner@gmail.com' })
    expect((await post('/auth/google/link', { code: g.code, verifier: g.verifier, password: 'wrong' })).status).toBe(403)
    expect(store.db.users[0].googleSub).toBeUndefined()
    const linked = await post('/auth/google/link', { code: g.code, verifier: g.verifier, password: 'correct-horse-1' })
    expect(linked.body.user.id).toBe(reg.body.user.id)
    expect(linked.body.memberships).toMatchObject([{ orgId: org.body.orgId, role: 'Owner' }])
    expect(store.db.users[0]).toMatchObject(before) // name, password, created date untouched
    expect(store.db.users).toHaveLength(1)
    expect(Object.keys(store.db.orgs)).toHaveLength(1)
    // Both ways in still work, and Google no longer asks for the password.
    expect((await post('/auth/login', { email: 'owner@gmail.com', password: 'correct-horse-1' })).status).toBe(200)
    expect((await google(person('owner@gmail.com'))).out.body.user.id).toBe(reg.body.user.id)
  })

  it('never reassigns a link to a different Google account', async () => {
    await google(person('a@gmail.com', 'first'))
    next = person('a@gmail.com', 'second')
    expect((await back()).error).toBe('conflict')
    expect(store.db.users.map(u => u.googleSub)).toEqual(['first'])
  })

  it('creates one account for simultaneous requests', async () => {
    next = person('race@gmail.com')
    const flows = [await back(), await back(), await back()]
    const outs = await Promise.all(flows.map(f => post('/auth/google/exchange', { code: f.code, verifier: f.verifier })))
    expect(outs.map(o => o.status)).toEqual([200, 200, 200])
    expect(new Set(outs.map(o => o.body.user.id)).size).toBe(1)
    expect(store.db.users).toHaveLength(1)
  })

  it('keeps no half-made account when saving fails', async () => {
    next = person('x@gmail.com')
    const f = await back(), save = store.save.bind(store)
    store.save = () => Promise.reject(new Error('database down'))
    expect((await post('/auth/google/exchange', { code: f.code, verifier: f.verifier })).status).toBe(500)
    expect(store.db.users).toHaveLength(0)
    store.save = save
    expect((await post('/auth/google/exchange', { code: f.code, verifier: f.verifier })).status).toBe(200)
  })

  it('handles cancel, failure and unverified email', async () => {
    next = person('c@gmail.com')
    expect(await back('error=access_denied')).toMatchObject({ path: '/login', error: 'cancelled' })
    next = new Error('bad token')
    expect((await back()).error).toBe('failed')
    expect(store.db.users).toHaveLength(0)
  })

  it('rejects a wrong or replayed state, a stolen one-time code and a reused one', async () => {
    next = person('s@gmail.com')
    const s = await start()
    const noCookie = await get(`/auth/google/callback?state=${s.state}&code=abc`)
    expect(noCookie.headers.get('location')).toContain('google_error=expired')
    await get(`/auth/google/callback?state=${s.state}&code=abc`, { cookie: s.cookie })
    const replay = await get(`/auth/google/callback?state=${s.state}&code=abc`, { cookie: s.cookie })
    expect(replay.headers.get('location')).toContain('google_error=expired')
    const f = await back()
    expect((await post('/auth/google/exchange', { code: f.code, verifier: 'someone-else' })).status).toBe(400)
    expect(store.db.users).toHaveLength(0)
    expect((await post('/auth/google/exchange', { code: f.code, verifier: f.verifier })).status).toBe(200)
    expect((await post('/auth/google/exchange', { code: f.code, verifier: f.verifier })).status).toBe(400)
  })

  it('cannot be given a password by the unproven reset, and cannot sign in with an empty one', async () => {
    const g = await google(person('g@gmail.com'))
    expect((await post('/auth/reset-password', { email: 'g@gmail.com', newPassword: 'attacker-pass-1' })).status).toBe(400)
    expect((await post('/auth/login', { email: 'g@gmail.com', password: '' })).status).toBe(401)
    expect((await post('/auth/change-password', { currentPassword: '', newPassword: 'whatever-123' }, g.out.body.token)).body.error).toMatch(/signs in with Google/)
  })
})

describe('ID token verification (real library, local signing key)', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
  const now = () => Math.floor(Date.now() / 1000)
  const jwt = (claims: object, key = privateKey) => {
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const body = `${part({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${part({ iss: 'https://accounts.google.com', aud: 'client-1', sub: '123', email: 'A@Gmail.com', email_verified: true, nonce: 'n', iat: now(), exp: now() + 300, ...claims })}`
    return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`
  }
  const identify = (idToken: string) => {
    const client = new OAuth2Client({ clientId: 'client-1' })
    client.getToken = (async () => ({ tokens: { id_token: idToken } })) as any
    client.getFederatedSignonCertsAsync = (async () => ({ certs: { k1: publicKey.export({ type: 'spki', format: 'pem' }) }, format: 'PEM' })) as any
    return createGoogleProvider(config, client).identify('code', 'verifier', 'n')
  }
  it('accepts a good token', async () => { await expect(identify(jwt({}))).resolves.toMatchObject({ sub: '123', email: 'a@gmail.com' }) })
  it.each([
    ['signature', () => jwt({}, other)],
    ['issuer', () => jwt({ iss: 'https://evil.example' })],
    ['audience', () => jwt({ aud: 'someone-else' })],
    ['expiry', () => jwt({ iat: now() - 7200, exp: now() - 3600 })],
    ['nonce', () => jwt({ nonce: 'other' })],
    ['verified email', () => jwt({ email_verified: false })],
  ])('rejects a bad %s', async (_name, make) => { await expect(identify(make())).rejects.toThrow() })
  it('asks only for identity scopes and always shows the account chooser', () => {
    const u = new URL(createGoogleProvider(config).authUrl({ state: 's', nonce: 'n', challenge: 'c' }))
    expect(u.searchParams.get('scope')).toBe('openid email profile')
    expect(u.searchParams.get('prompt')).toBe('select_account')
    expect(u.searchParams.has('access_type')).toBe(false)
  })
  it('stays off without complete, safe configuration', () => {
    expect(googleConfig({})).toBeNull()
    expect(googleConfig({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', GOOGLE_REDIRECT_URI: 'http://example.com/cb', WEB_APP_URL: 'https://x.com' })).toBeNull()
  })
})

describe('Google profile picture as the account avatar', () => {
  const photo = 'https://lh3.googleusercontent.com/a/ada'
  const ada = (picture?: string): GoogleIdentity => ({ sub: 'sub-ada', email: 'ada@gmail.com', name: 'Ada Obi', ...(picture ? { picture } : {}) })
  const me = async (token: string) => ((await (await get('/me', { authorization: `Bearer ${token}` })).json()) as any).user
  const login = () => post('/auth/login', { email: 'ada@gmail.com', password: 'correct-horse-1' })

  it('A: a new Google account gets the picture at once', async () => {
    const g = await google(ada(photo))
    expect(g.out.body.user.picture).toBe(photo)
    expect((await me(g.out.body.token)).picture).toBe(photo)
  })

  it('B and C: linking saves the picture, and password sign-in keeps showing it', async () => {
    const reg = await register('ada@gmail.com')
    expect(reg.body.user).not.toHaveProperty('picture')
    const g = await google(ada(photo))
    const linked = await post('/auth/google/link', { code: g.code, verifier: g.verifier, password: 'correct-horse-1' })
    expect(linked.body.user).toMatchObject({ id: reg.body.user.id, picture: photo })
    const again = await login()
    expect(again.body.user.picture).toBe(photo)
    expect((await me(again.body.token)).picture).toBe(photo)
    expect(store.db.users).toHaveLength(1)
  })

  it('D: a returning Google user gets the newer picture, and it is saved', async () => {
    await google(ada(photo))
    const save = vi.spyOn(store, 'save')
    expect((await google(ada(`${photo}-2`))).out.body.user.picture).toBe(`${photo}-2`)
    expect(save).toHaveBeenCalledTimes(1)
    await google(ada(`${photo}-2`))
    expect(save).toHaveBeenCalledTimes(1) // unchanged picture: nothing to write
  })

  it('D: an account linked before it had a picture gets one at its next Google sign-in', async () => {
    await google(ada())
    expect((await google(ada(photo))).out.body.user.picture).toBe(photo)
  })

  it('E: a password-only account has no picture, and cannot set one itself', async () => {
    const reg = await post('/auth/register', { name: 'Ada', email: 'ada@gmail.com', password: 'correct-horse-1', picture: photo, googlePicture: photo })
    expect(reg.body.user).not.toHaveProperty('picture')
    expect((await login()).body.user).not.toHaveProperty('picture')
    expect(store.db.users[0].googlePicture).toBeUndefined()
  })

  it('F: a missing picture does not break sign-in, and does not erase a saved one', async () => {
    const first = await google(ada())
    expect(first.out.status).toBe(200)
    expect(first.out.body.user).not.toHaveProperty('picture')
    await google(ada(photo))
    expect((await google(ada())).out.body.user.picture).toBe(photo)
  })

  it('still signs in when saving a refreshed picture fails', async () => {
    await google(ada(photo))
    vi.spyOn(store, 'save').mockRejectedValueOnce(new Error('database down'))
    const out = (await google(ada(`${photo}-2`))).out
    expect(out.status).toBe(200)
    expect(out.body.user.picture).toBe(photo)
  })
})

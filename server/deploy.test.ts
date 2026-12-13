// @vitest-environment node
import type { AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { parseOrigins, trustProxyOf } from './deploy'
import { Store, type Persistence } from './store'

const closers: (() => unknown)[] = []
afterAll(() => closers.forEach(c => c()))
async function serve(store: Persistence, opts: Parameters<typeof createApp>[1] = {}) {
  const srv = createApp(store, opts).listen(0); await new Promise(r => srv.once('listening', r)); closers.push(() => srv.close())
  return `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
}

describe('CORS for a frontend on another address', () => {
  it('parses the origin list forgivingly (spaces, trailing slashes, empties)', () => {
    expect(parseOrigins(' https://a.onrender.com/ , https://b.com,, ')).toEqual(['https://a.onrender.com', 'https://b.com'])
    expect(parseOrigins(undefined)).toEqual([]); expect(parseOrigins('')).toEqual([])
  })
  it('answers the browser preflight for an allowed origin, including the Authorization header', async () => {
    const url = await serve(new Store(null), { corsOrigins: ['https://sentry-web.onrender.com'] })
    const r = await fetch(`${url}/api/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://sentry-web.onrender.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,authorization' } })
    expect(r.status).toBe(204)
    expect(r.headers.get('access-control-allow-origin')).toBe('https://sentry-web.onrender.com')
    expect(r.headers.get('access-control-allow-headers')).toMatch(/Authorization/i); expect(r.headers.get('access-control-allow-headers')).toMatch(/Content-Type/i)
    expect(r.headers.get('access-control-allow-methods')).toMatch(/PATCH/); expect(r.headers.get('access-control-allow-methods')).toMatch(/DELETE/)
    expect(r.headers.get('access-control-allow-credentials')).toBeNull() // tokens travel in a header, not cookies
    expect(r.headers.get('vary')).toMatch(/Origin/i)
  })
  it('adds the header to real responses (including errors) for an allowed origin only', async () => {
    const url = await serve(new Store(null), { corsOrigins: ['https://sentry-web.onrender.com'] })
    const ok = await fetch(`${url}/api/live`, { headers: { origin: 'https://sentry-web.onrender.com' } })
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://sentry-web.onrender.com')
    const err = await fetch(`${url}/api/me`, { headers: { origin: 'https://sentry-web.onrender.com' } })
    expect(err.status).toBe(401); expect(err.headers.get('access-control-allow-origin')).toBe('https://sentry-web.onrender.com')
    for (const origin of ['https://evil.example', 'http://sentry-web.onrender.com', 'https://sentry-web.onrender.com.evil.example']) {
      const bad = await fetch(`${url}/api/live`, { headers: { origin } }); expect(bad.headers.get('access-control-allow-origin')).toBeNull()
      const pre = await fetch(`${url}/api/live`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET' } }); expect(pre.headers.get('access-control-allow-origin')).toBeNull(); expect(pre.headers.get('access-control-allow-methods')).toBeNull()
    }
  })
  it('does nothing when no origins are configured (same-origin and the Vite dev proxy keep working)', async () => {
    const url = await serve(new Store(null), { corsOrigins: [] })
    const r = await fetch(`${url}/api/live`, { headers: { origin: 'https://anything.example' } }); expect(r.status).toBe(200); expect(r.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('does not advertise Express', async () => {
    const r = await fetch(`${await serve(new Store(null))}/api/live`); expect(r.headers.get('x-powered-by')).toBeNull()
  })
})

describe('health checks', () => {
  it('/api/live answers without touching the database', async () => {
    let pings = 0
    const store: Persistence = { ...new Store(null), db: new Store(null).db, save() {}, ping: async () => { pings++ } }
    const r = await fetch(`${await serve(store)}/api/live`); expect(await r.json()).toEqual({ ok: true }); expect(pings).toBe(0)
  })
  it('/api/health reports db:true when the database answers, and 503 db:false when it does not', async () => {
    const base = new Store(null)
    const up = await serve({ db: base.db, save() {}, ping: async () => {} })
    expect(await (await fetch(`${up}/api/health`)).json()).toEqual({ ok: true, db: true })
    const down = await serve({ db: base.db, save() {}, ping: async () => { throw new Error('connection refused to postgres://u:SECRET@h/db') } })
    const r = await fetch(`${down}/api/health`); expect(r.status).toBe(503)
    const body = await r.text(); expect(JSON.parse(body)).toEqual({ ok: false, db: false }); expect(body).not.toContain('SECRET')
  })
  it('/api/health still answers {ok:true} for the file store', async () => {
    expect(await (await fetch(`${await serve(new Store(null))}/api/health`)).json()).toEqual({ ok: true })
  })
})

describe('TRUST_PROXY', () => {
  it('parses hop counts and booleans', () => {
    expect(trustProxyOf('1')).toBe(1); expect(trustProxyOf(' 2 ')).toBe(2); expect(trustProxyOf('true')).toBe(true); expect(trustProxyOf('false')).toBe(false)
    expect(trustProxyOf('loopback')).toBe('loopback'); expect(trustProxyOf('')).toBeUndefined(); expect(trustProxyOf(undefined)).toBeUndefined()
  })
  it('makes the rate limiter see each visitor behind a proxy, and not otherwise', async () => {
    // Reset attempts are limited to 30 per client address. Behind a proxy without TRUST_PROXY every visitor looks like the proxy's one address.
    const attempt = (url: string, ip: string) => fetch(`${url}/api/auth/reset-password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ email: `nobody-${Math.random()}@x.com`, newPassword: 'correct-horse-1' }) })
    const statuses = async (url: string) => { const out: number[] = []; for (let i = 0; i < 40; i++) out.push((await attempt(url, i % 2 ? '203.0.113.7' : '203.0.113.8')).status); return out }
    const naive = await statuses(await serve(new Store(null), { inAppReset: true }))
    const trusting = await statuses(await serve(new Store(null), { inAppReset: true, trustProxy: 1 }))
    expect(naive.filter(s => s === 429).length).toBe(10) // 2 visitors x 20 attempts: they share one bucket, so the last 10 are refused
    expect(trusting).not.toContain(429) // 20 attempts each, counted separately
  })
})

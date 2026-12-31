import crypto from 'node:crypto'
import type { Express, Request, RequestHandler, Response } from 'express'
import { OAuth2Client } from 'google-auth-library'
import { signToken, verifyPassword } from './auth'
import { TOO_MANY } from './accounts'
import { AttemptLimiter } from './rateLimit'
import { HttpError } from './service'
import type { Persistence, User } from './store'

/**
 * "Continue with Google": OpenID Connect authorization-code flow with PKCE, run entirely by the server.
 *
 *  1. /start     remembers state + nonce, sets a state cookie and sends the browser to Google's account chooser.
 *  2. /callback  checks the state, trades the code for an ID token, verifies it, and sends the browser back to the
 *                web app with a short-lived one-time code (in the URL fragment). No session token is ever in a URL.
 *  3. /exchange  the web app trades that code, plus the secret only the starting browser holds, for the same
 *                session token that password sign-in issues.
 *  4. /link      only when the email already has a password account: the password proves ownership, once.
 *
 * Why /link exists: Sentry does not verify email addresses at sign-up, so a password account under an address is not
 * proof that it belongs to the address's owner. Linking on the email alone would let someone register another
 * person's address in advance and keep access after that person signs in with Google.
 *
 * Pending flows are held in memory (one API process, like the rate limiters). A restart only means "try again".
 */

export interface GoogleConfig { clientId: string; clientSecret: string; redirectUri: string; webUrl: string }
export interface GoogleIdentity { sub: string; email: string; name: string; picture?: string }
export interface GoogleProvider {
  authUrl(p: { state: string; nonce: string; challenge: string }): string
  /** Trades the code and returns the identity from the VERIFIED ID token. Throws if anything does not check out. */
  identify(code: string, codeVerifier: string, nonce: string): Promise<GoogleIdentity>
}

/** All four variables are needed; anything missing or malformed leaves Google sign-in switched off. */
export function googleConfig(env: NodeJS.ProcessEnv = process.env): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim(), clientSecret = env.GOOGLE_CLIENT_SECRET?.trim(), redirectUri = env.GOOGLE_REDIRECT_URI?.trim(), web = env.WEB_APP_URL?.trim().replace(/\/+$/, '')
  if (!clientId && !clientSecret) return null
  const off = (why: string) => { console.warn(`Google sign-in is off: ${why}`); return null }
  if (!clientId || !clientSecret || !redirectUri || !web) return off('set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and WEB_APP_URL.')
  for (const [name, v] of [['GOOGLE_REDIRECT_URI', redirectUri], ['WEB_APP_URL', web]]) {
    let u: URL
    try { u = new URL(v) } catch { return off(`${name} is not a valid URL.`) }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return off(`${name} must use https (http is allowed for localhost only).`)
  }
  return { clientId, clientSecret, redirectUri, webUrl: web }
}

export function createGoogleProvider(cfg: GoogleConfig, client = new OAuth2Client({ clientId: cfg.clientId, clientSecret: cfg.clientSecret, redirectUri: cfg.redirectUri })): GoogleProvider {
  return {
    authUrl({ state, nonce, challenge }) {
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      u.search = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' }).toString()
      return u.toString()
    },
    async identify(code, codeVerifier, nonce) {
      const { tokens } = await client.getToken({ code, codeVerifier, redirect_uri: cfg.redirectUri })
      if (!tokens.id_token) throw new Error('Google returned no ID token')
      // Checks signature (against Google's published keys), issuer, audience and expiry. Access tokens are discarded.
      const p = (await client.verifyIdToken({ idToken: tokens.id_token, audience: cfg.clientId })).getPayload()
      if (!p?.sub) throw new Error('ID token has no subject')
      if (p.nonce !== nonce) throw new Error('ID token nonce does not match')
      if (p.email_verified !== true || !p.email) throw new HttpError(403, 'unverified')
      const email = p.email.trim().toLowerCase()
      if (email.length > 255) throw new Error('Email is too long')
      return { sub: p.sub, email, name: (p.name?.trim() || email.split('@')[0]).slice(0, 200), ...(p.picture?.startsWith('https://') && p.picture.length <= 2048 ? { picture: p.picture } : {}) }
    },
  }
}

const COOKIE = 'sentry_google_state'
const TTL = 10 * 60_000
const random = () => crypto.randomBytes(32).toString('base64url')
const sha = (v: string) => crypto.createHash('sha256').update(v).digest('base64url')
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Short-lived, size-capped, in-memory records. */
function pending<T>(max = 5000) {
  const map = new Map<string, T & { expires: number }>()
  return {
    add(key: string, value: T) {
      for (const [k, v] of map) if (v.expires <= Date.now() || map.size >= max) map.delete(k)
      map.set(key, { ...value, expires: Date.now() + TTL })
    },
    get(key: string) { const v = map.get(key); return v && v.expires > Date.now() ? v : undefined },
    delete(key: string) { map.delete(key) },
  }
}

export function registerGoogleRoutes(o: {
  app: Express; store: Persistence; secret: string; config: GoogleConfig | null; provider?: GoogleProvider
  wrap: (fn: (req: Request, res: Response) => unknown) => RequestHandler
  session: (userId: string) => object
}) {
  const { app, store, secret, config, wrap, session } = o
  const provider = config ? (o.provider ?? createGoogleProvider(config)) : null
  const flows = pending<{ nonce: string; codeVerifier: string; challenge: string }>()
  const tickets = pending<{ identity: GoogleIdentity; challenge: string }>()
  const starts = new AttemptLimiter(30, TTL), wrongPassword = new AttemptLimiter(5, 15 * 60_000)
  /** Accounts being written right now, so a simultaneous request waits for the save instead of racing it. */
  const creating = new Map<string, Promise<string>>()

  const signedIn = (u: User) => ({ token: signToken(u.id, secret, undefined, u.sessionVersion ?? 0), ...session(u.id) })
  const bySub = (sub: string) => store.db.users.find(u => u.googleSub === sub)
  const CONFLICT = 'That email address already belongs to a Sentry account that is linked to a different Google account.'
  const EXPIRED = 'Your Google sign-in expired. Please try again.'
  const cookie = (res: Response, value: string, maxAge: number) =>
    res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${config!.redirectUri.startsWith('https:') ? '; Secure' : ''}`)
  const enabled = () => { if (!config || !provider) throw new HttpError(404, 'Google sign-in is not set up on this server yet.') }

  app.get('/api/auth/google/config', (_q, res) => { res.json({ enabled: !!provider }) })

  app.get('/api/auth/google/start', wrap((req, res) => {
    enabled()
    const fail = (code: string) => res.redirect(`${config!.webUrl}/login#google_error=${code}`)
    const challenge = str(req.query.challenge), ip = req.ip ?? ''
    if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) return void fail('failed')
    if (starts.blocked(ip)) return void fail('busy')
    starts.hit(ip)
    const state = random(), nonce = random(), codeVerifier = random()
    flows.add(state, { nonce, codeVerifier, challenge })
    cookie(res, state, TTL / 1000)
    res.redirect(provider!.authUrl({ state, nonce, challenge: sha(codeVerifier) }))
  }))

  app.get('/api/auth/google/callback', wrap(async (req, res) => {
    enabled()
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer')
    const fail = (code: string) => res.redirect(`${config!.webUrl}/login#google_error=${code}`)
    const state = str(req.query.state), flow = flows.get(state)
    const mine = (req.headers.cookie ?? '').split(';').some(c => c.trim() === `${COOKIE}=${state}`)
    if (!state || !flow || !mine) return void fail('expired')
    flows.delete(state) // single use
    cookie(res, '', 0)
    if (req.query.error) return void fail(req.query.error === 'access_denied' ? 'cancelled' : 'failed')
    let identity: GoogleIdentity
    try { identity = await provider!.identify(str(req.query.code), flow.codeVerifier, flow.nonce) }
    catch (e) {
      if (e instanceof HttpError && e.message === 'unverified') return void fail('unverified')
      console.warn(`Google sign-in could not be verified: ${e instanceof Error ? e.message : e}`)
      return void fail('failed')
    }
    const existing = bySub(identity.sub) ? undefined : store.db.users.find(u => u.email === identity.email)
    if (existing?.googleSub) return void fail('conflict')
    const code = random()
    tickets.add(code, { identity, challenge: flow.challenge })
    res.redirect(`${config!.webUrl}/${existing ? 'login' : ''}#google_code=${code}`)
  }))

  /** The one-time code is only good in the browser that started the flow (it holds the value behind `challenge`). */
  const ticketOf = (req: Request) => {
    enabled()
    const b = (req.body ?? {}) as Record<string, unknown>, code = str(b.code), t = tickets.get(code)
    if (!t || sha(str(b.verifier)) !== t.challenge) throw new HttpError(400, EXPIRED)
    return { code, t, password: str(b.password) }
  }

  /** Keeps the saved picture current. No picture from Google keeps the old one, and a failed save must not block sign-in. */
  async function refreshPicture(u: User, picture: string | undefined) {
    if (!picture || picture === u.googlePicture) return
    const before = u.googlePicture
    u.googlePicture = picture
    try { await store.save() }
    catch (e) { u.googlePicture = before; console.warn(`Could not save the Google profile picture: ${e instanceof Error ? e.message : e}`) }
  }

  /** Finds or creates the account. Everything up to the save is synchronous, so two requests cannot both create one. */
  async function resolve(identity: GoogleIdentity): Promise<string | null> {
    const inFlight = creating.get(identity.sub)
    if (inFlight) return inFlight
    const linked = bySub(identity.sub)
    if (linked) { await refreshPicture(linked, identity.picture); return linked.id }
    const sameEmail = store.db.users.find(u => u.email === identity.email)
    if (sameEmail) { if (sameEmail.googleSub) throw new HttpError(409, CONFLICT); return null }
    // Same new-account shape as /api/auth/register: no organization or role yet, so the app opens onboarding.
    const id = crypto.randomUUID()
    const user: User = { id, email: identity.email, name: identity.name, salt: '', hash: '', createdAt: Date.now(), googleSub: identity.sub, ...(identity.picture ? { googlePicture: identity.picture } : {}) }
    store.db.users.push(user)
    const saved = (async () => {
      try { await store.save(); return id }
      catch (e) { store.db.users.splice(store.db.users.indexOf(user), 1); throw e }
      finally { creating.delete(identity.sub) }
    })()
    creating.set(identity.sub, saved)
    return saved
  }

  app.post('/api/auth/google/exchange', wrap(async req => {
    const { code, t } = ticketOf(req)
    const id = await resolve(t.identity)
    if (!id) return { linkRequired: true, email: t.identity.email }
    tickets.delete(code)
    return signedIn(store.db.users.find(u => u.id === id)!)
  }))

  app.post('/api/auth/google/link', wrap(async req => {
    const { code, t, password } = ticketOf(req), { identity } = t
    const u = store.db.users.find(x => x.email === identity.email)
    if (!u) throw new HttpError(400, EXPIRED)
    if (wrongPassword.blocked(u.id)) throw new HttpError(429, TOO_MANY)
    if (!verifyPassword(password, u.salt, u.hash)) { wrongPassword.hit(u.id); throw new HttpError(403, 'Incorrect password') }
    wrongPassword.clear(u.id)
    const owner = bySub(identity.sub)
    if ((owner && owner !== u) || (u.googleSub && u.googleSub !== identity.sub)) throw new HttpError(409, 'That Google account is already linked to another Sentry account.')
    tickets.delete(code)
    const before = { googleSub: u.googleSub, googlePicture: u.googlePicture }
    Object.assign(u, { googleSub: identity.sub, googlePicture: identity.picture ?? u.googlePicture }) // nothing else on the account changes
    try { await store.save() } catch (e) { Object.assign(u, before); throw e }
    return signedIn(u)
  }))
}

import crypto from 'node:crypto'
import express, { type NextFunction, type Request, type Response } from 'express'
import { hashPassword, signToken, verifyPassword, verifyToken } from './auth'
import { changePassword, inAppRecovery, inAppResetEnabled, newLimiters, resetPassword } from './accounts'
import { passwordProblem } from '../src/data/passwordPolicy'
import { cors, parseOrigins, trustProxyOf } from './deploy'
import { googleConfig, registerGoogleRoutes, type GoogleConfig, type GoogleProvider } from './google'
import * as svc from './service'
import { HttpError, can, CAP_REFUSAL, type Cap } from './service'
import type { OrgData, Persistence } from './store'
import { registerAiRoutes } from './ai/routes'
import { createAiRuntime, type AiRuntime } from './ai/runtime'
type Ctx = { d: OrgData; userId: string; userName: string; role: string; req: Request }
/** `inAppReset`: allow the signed-out reset that has no email proof (see server/accounts.ts). Defaults to inAppResetEnabled(): on in development, off when NODE_ENV=production.
 *  `corsOrigins`: web addresses allowed to call the API from another origin (default: CORS_ORIGINS, comma separated). `trustProxy`: how many reverse proxies sit in front (default: TRUST_PROXY; Render needs 1). */
export function createApp(store: Persistence, opts: { inAppReset?: boolean; corsOrigins?: string[]; trustProxy?: string | number | boolean; ai?: { runtime: AiRuntime }; google?: { config: GoogleConfig; provider?: GoogleProvider } } = {}) {
  const app = express(), secret = process.env.SENTINEL_SECRET ?? store.db.secret, inAppReset = opts.inAppReset ?? inAppResetEnabled(), limits = newLimiters()
  app.disable('x-powered-by')
  const proxies = trustProxyOf(opts.trustProxy ?? process.env.TRUST_PROXY); if (proxies !== undefined) app.set('trust proxy', proxies) // behind Render's proxy, req.ip is the visitor only with this set (the rate limiters key on it)
  app.use(cors(opts.corsOrigins ?? parseOrigins(process.env.CORS_ORIGINS)))
  app.use(express.json({ limit: '5mb' }))
  const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).then(out => { if (out !== undefined) res.json(out) }).catch(next) }
  const auth = (req: Request, res: Response, next: NextFunction) => {
    const h = req.headers.authorization ?? '', p = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '', secret)
    // A token is only good for the password it was issued under: changing the password bumps sessionVersion and ends every older session.
    const u = p && store.db.users.find(x => x.id === p.sub)
    if (!p || !u || p.ver !== (u.sessionVersion ?? 0)) return next(new HttpError(401, 'Sign in required'))
    res.locals.userId = p.sub; next()
  }
  const body = (req: Request) => (req.body ?? {}) as Record<string, unknown>
  const session = (userId: string) => ({ user: pub(userId), plan: svc.planOfUser(store.db, userId).id, memberships: Object.values(store.db.orgs).flatMap(o => { const m = o.members.find(x => x.userId === userId); return m ? [{ orgId: o.org.id, orgName: o.org.name, role: m.role }] : [] }) })
  const pub = (id: string) => { const u = store.db.users.find(x => x.id === id)!; return { id: u.id, name: u.name, email: u.email, ...(u.googleSub && u.googlePicture ? { picture: u.googlePicture } : {}) } }

  // /api/live never touches the database (use it for the hosting platform's health check, so it does not keep a suspended database awake).
  // /api/health also proves the database answers: {"ok":true,"db":true}.
  app.get('/api/live', (_q, r) => { r.json({ ok: true }) })
  app.get('/api/health', (_q, r) => {
    if (!store.ping) return void r.json({ ok: true })
    store.ping().then(() => r.json({ ok: true, db: true }), e => { console.error('Health check: the database did not answer:', e instanceof Error ? e.message : e); r.status(503).json({ ok: false, db: false }) })
  })
  app.post('/api/auth/register', wrap(async req => {
    const b = body(req), email = String(b.email ?? '').trim().toLowerCase(), name = String(b.name ?? '').trim(), pw = String(b.password ?? '')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address')
    if (email.length > 255) throw new HttpError(400, 'Email is too long'); if (!name || name.length > 200) throw new HttpError(400, 'Name is required (200 characters at most)'); { const problem = passwordProblem(pw); if (problem) throw new HttpError(400, problem) }
    if (store.db.users.some(u => u.email === email)) throw new HttpError(409, 'An account with that email already exists')
    const id = crypto.randomUUID(); store.db.users.push({ id, email, name, ...hashPassword(pw), createdAt: Date.now() }); await store.save()
    return { token: signToken(id, secret), ...session(id) }
  }))
  app.post('/api/auth/login', wrap(req => {
    const b = body(req), u = store.db.users.find(x => x.email === String(b.email ?? '').trim().toLowerCase())
    if (!u || !verifyPassword(String(b.password ?? ''), u.salt, u.hash)) throw new HttpError(401, 'Incorrect email or password')
    return { token: signToken(u.id, secret, undefined, u.sessionVersion ?? 0), ...session(u.id) }
  }))
  registerGoogleRoutes({ app, store, secret, config: opts.google?.config ?? googleConfig(), provider: opts.google?.provider, wrap, session })
  // Password changes. Neither route returns a token: after a change the person signs in again with the new password.
  app.post('/api/auth/change-password', auth, wrap(async (req, res) => { await changePassword(store, limits, res.locals.userId, body(req)); return { ok: true } }))
  app.post('/api/auth/reset-password', wrap(async req => {
    if (!inAppReset) throw new HttpError(403, 'Resetting a forgotten password is not available on this server yet. Email recovery is coming.')
    await resetPassword(store, limits, req.ip ?? '', body(req), inAppRecovery); return { ok: true }
  }))
  app.get('/api/me', auth, wrap((_q, res) => session(res.locals.userId)))
  app.post('/api/orgs', auth, wrap(async (req, res) => { const d = svc.createOrg(store.db, res.locals.userId, body(req)); await store.save(); return { orgId: d.org.id, orgName: d.org.name, workspace: svc.snapshot(store.db, d) } }))

  // Plan changes. No payment provider is connected yet: when one is, this is where its confirmation (webhook) should set the plan.
  app.put('/api/plan', auth, wrap(async (req, res) => { svc.setPlan(store.db, res.locals.userId, body(req)); await store.save(); return { plan: svc.planOfUser(store.db, res.locals.userId).id } }))

  // Every org route resolves the organization from the caller's own memberships: non-members get 404, and wrong roles get 403.
  const org = (method: 'get' | 'post' | 'patch' | 'delete', path: string, cap: Cap, fn: (c: Ctx) => unknown) =>
    app[method](`/api/orgs/:orgId${path}`, auth, wrap(async (req, res) => {
      const d = store.db.orgs[String(req.params.orgId)], m = d?.members.find(x => x.userId === res.locals.userId)
      if (!d || !m) throw new HttpError(404, 'Organization not found')
      if (!can(cap, m.role)) throw new HttpError(403, `Your role (${m.role}) cannot ${CAP_REFUSAL[cap]}`)
      const out = (await fn({ d, userId: res.locals.userId, userName: pub(res.locals.userId).name, role: m.role, req })) ?? {}
      if (method !== 'get') await store.save()
      return { workspace: svc.snapshot(store.db, store.db.orgs[d.org.id] ?? d), ...(out as object) }
    }))
  org('get', '', 'read', () => ({}))
  org('patch', '', 'org', ({ d, userId, role, req }) => { svc.patchOrg(d, body(req)); if (role === 'Owner') svc.setOwnerName(store.db, userId, d.org.id, body(req).ownerName) })
  org('delete', '', 'org', ({ d, role }) => { if (role !== 'Owner') throw new HttpError(403, 'Only the Owner can delete the organization'); delete store.db.orgs[d.org.id] })
  org('post', '/members', 'org', ({ d, req }) => { svc.addMember(store.db, d, body(req)) })
  org('patch', '/members/:userId', 'org', ({ d, userId, role, req }) => { svc.setMemberRole(d, { userId, role }, String(req.params.userId), body(req)) })
  org('delete', '/members/:userId', 'org', ({ d, userId, role, req }) => { svc.removeMember(d, { userId, role }, String(req.params.userId), body(req)) })
  org('post', '/assets', 'assets', ({ d, req }) => ({ asset: svc.addAsset(d, body(req)) }))
  org('post', '/assets/bulk', 'assets', ({ d, req }) => svc.addAssets(d, body(req).assets))
  org('patch', '/assets/:id', 'assets', ({ d, req }) => svc.patchAsset(d, String(req.params.id), body(req)))
  org('post', '/readings', 'records', ({ d, req }) => svc.submitReading(d, body(req)))
  org('post', '/readings/import', 'records', ({ d, req }) => svc.importReadings(d, body(req).readings))
  org('post', '/investigations', 'investigate', ({ d, req }) => ({ investigation: svc.openInvestigation(d, body(req)) }))
  org('patch', '/investigations/:id', 'investigate', ({ d, req }) => { svc.setInvStatus(d, String(req.params.id), body(req)) })
  org('post', '/investigations/:id/notes', 'notes', ({ d, req, userName }) => { svc.addNote(d, String(req.params.id), userName, body(req)) })
  org('post', '/maintenance', 'investigate', ({ d, req }) => { svc.addMaintenance(d, body(req)) })
  org('patch', '/maintenance/:id', 'maintStatus', ({ d, req }) => { svc.setMaintStatus(d, String(req.params.id), body(req)) })

  // Mastra AI: created on first use, so a server that never serves an AI request never loads the model or opens its stores.
  let aiRuntime = opts.ai?.runtime
  registerAiRoutes({ app, store, auth, wrap, runtime: () => (aiRuntime ??= createAiRuntime()), modelInjected: Boolean(opts.ai) })

  app.use((_q, _r, next) => next(new HttpError(404, 'Not found')))
  app.use((err: Error, _q: Request, res: Response, _n: NextFunction) => {
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, ...((err as { code?: string }).code ? { code: (err as { code?: string }).code } : {}) })
    if ((err as { type?: string }).type === 'entity.parse.failed') return void res.status(400).json({ error: 'Request body is not valid JSON' })
    console.error(err); res.status(500).json({ error: 'Something went wrong on the server' })
  })
  return app
}

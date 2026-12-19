import crypto from 'node:crypto'
import { handleChatStream } from '@mastra/ai-sdk'
import { toAISdkMessages } from '@mastra/ai-sdk/ui'
import { RequestContext } from '@mastra/core/request-context'
import { pipeUIMessageStreamToResponse } from 'ai'
import type { Express, NextFunction, Request, Response } from 'express'
import { aiUnavailableMessage, planHasAi } from '../../src/data/plans'
import { AttemptLimiter } from '../rateLimit'
import * as svc from '../service'
import { HttpError } from '../service'
import type { Persistence } from '../store'
import { aiEnv, AGENT_ID, resourceIdOf, type AiRuntime } from './runtime'
import { canPropose, type ProposalKind } from './proposals'
import { makeScope, SCOPE_KEY } from './scope'

/** A refusal the web app can recognise (and show the upgrade prompt for) without parsing English. */
export class AiError extends HttpError { constructor(status: number, message: string, public code: 'ai_plan_required' | 'ai_not_configured' | 'ai_busy' | 'ai_rate_limited') { super(status, message) } }

const MAX_MESSAGE = 8000
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
const textOf = (m: { parts?: { type: string; text?: string }[] } | undefined) => (m?.parts ?? []).filter(p => p.type === 'text').map(p => p.text ?? '').join('').trim()

interface Deps {
  app: Express; store: Persistence
  auth: (req: Request, res: Response, next: NextFunction) => void
  wrap: (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => void
  runtime: () => AiRuntime
  /** True when a model has been injected (tests): the real provider key is then not needed. */
  modelInjected?: boolean
  now?: () => number
}

export function registerAiRoutes({ app, store, auth, wrap, runtime, modelInjected, now = Date.now }: Deps) {
  const chatLimit = new AttemptLimiter(30, 60_000, now) // messages per person per minute
  const active = new Set<string>() // one answer being written per person and conversation at a time

  /**
   * The ONE place a request becomes an AI scope. The organization comes from the person's own memberships (never from the body),
   * their role from the member list, and the plan from the organization owner's current plan. Every AI route goes through here.
   */
  function resolve(req: Request, res: Response, { requirePlan = true } = {}) {
    const d = store.db.orgs[String(req.params.orgId)], m = d?.members.find(x => x.userId === res.locals.userId)
    if (!d || !m) throw new HttpError(404, 'Organization not found')
    const plan = svc.planOfOrg(store.db, d), user = store.db.users.find(x => x.id === res.locals.userId)!
    if (requirePlan) {
      if (!planHasAi(plan)) throw new AiError(403, aiUnavailableMessage(plan), 'ai_plan_required')
      if (!modelInjected && !aiEnv().chatKeyPresent) throw new AiError(503, 'Sentry AI is not set up on this server yet. Ask your administrator to add the AI provider key.', 'ai_not_configured')
    }
    const people = new Map(d.members.flatMap(x => { const u = store.db.users.find(y => y.id === x.userId); return u ? [[x.userId, { name: u.name, role: x.role }] as const] : [] }))
    return { d, plan, userId: user.id, userName: user.name, role: m.role, resource: resourceIdOf(d.org.id, user.id), scope: makeScope({ orgId: d.org.id, userId: user.id, userName: user.name, role: m.role, d, people, now }) }
  }

  /** Does this person's own memory hold this thread? Another person's or another workspace's thread is indistinguishable from a missing one. */
  async function ownThread(rt: AiRuntime, threadId: string, resource: string, orgId: string) {
    if (!isUuid(threadId)) throw new HttpError(404, 'Conversation not found')
    const t = await rt.memory.getThreadById({ threadId })
    if (t && (t.resourceId !== resource || (t.metadata as { orgId?: string } | undefined)?.orgId !== orgId)) throw new HttpError(404, 'Conversation not found')
    return t ?? undefined
  }

  // Whether the assistant is available here, and why not. Never 403s for a plan: the interface uses it to choose between the chat and the upgrade banner.
  app.get('/api/orgs/:orgId/ai/access', auth, wrap((req, res) => {
    const r = resolve(req, res, { requirePlan: false }), configured = modelInjected || aiEnv().chatKeyPresent, entitled = planHasAi(r.plan)
    return {
      enabled: entitled && Boolean(configured), entitled, configured: Boolean(configured), plan: { id: r.plan.id, name: r.plan.name }, role: r.role,
      reason: !entitled ? 'plan' : !configured ? 'not_configured' : undefined,
      canPropose: { engineer_note: canPropose('engineer_note', r.role), work_order: canPropose('work_order', r.role), open_investigation: canPropose('open_investigation', r.role) },
    }
  }))

  app.get('/api/orgs/:orgId/ai/threads', auth, wrap(async (req, res) => {
    const r = resolve(req, res), rt = runtime()
    const out = await rt.memory.listThreads({ filter: { resourceId: r.resource, metadata: { orgId: r.d.org.id } }, page: 0, perPage: 50, orderBy: { field: 'updatedAt', direction: 'DESC' } })
    return { threads: out.threads.map(t => ({ id: t.id, title: t.title ?? 'New conversation', updatedAt: new Date(t.updatedAt).toISOString() })) }
  }))

  app.get('/api/orgs/:orgId/ai/threads/:threadId/messages', auth, wrap(async (req, res) => {
    const r = resolve(req, res), rt = runtime(), t = await ownThread(rt, String(req.params.threadId), r.resource, r.d.org.id)
    if (!t) throw new HttpError(404, 'Conversation not found')
    const { messages } = await rt.memory.recall({ threadId: t.id, resourceId: r.resource, perPage: false })
    return { messages: toAISdkMessages(messages, { version: 'v7' }), proposals: rt.proposals.list(r.d.org.id, r.userId).map(p => ({ id: p.id, status: p.status, result: p.result, error: p.error })) }
  }))

  app.patch('/api/orgs/:orgId/ai/threads/:threadId', auth, wrap(async (req, res) => {
    const r = resolve(req, res), rt = runtime(), t = await ownThread(rt, String(req.params.threadId), r.resource, r.d.org.id), title = String((req.body ?? {}).title ?? '').trim().slice(0, 80)
    if (!t) throw new HttpError(404, 'Conversation not found'); if (!title) throw new HttpError(400, 'A title is required')
    await rt.memory.updateThread({ id: t.id, title, metadata: t.metadata ?? {} }); return { ok: true }
  }))

  app.delete('/api/orgs/:orgId/ai/threads/:threadId', auth, wrap(async (req, res) => {
    const r = resolve(req, res), rt = runtime(), t = await ownThread(rt, String(req.params.threadId), r.resource, r.d.org.id)
    if (!t) throw new HttpError(404, 'Conversation not found')
    await rt.memory.deleteThread(t.id); return { ok: true }
  }))

  app.post('/api/orgs/:orgId/ai/chat', auth, wrap(async (req, res) => {
    const r = resolve(req, res), rt = runtime(), b = (req.body ?? {}) as { id?: unknown; messages?: { role?: string; parts?: { type: string; text?: string }[] }[] }
    const last = Array.isArray(b.messages) ? b.messages[b.messages.length - 1] : undefined, text = textOf(last)
    if (last?.role !== 'user' || !text) throw new HttpError(400, 'Send a message to start.')
    if (text.length > MAX_MESSAGE) throw new HttpError(400, `That message is too long (${MAX_MESSAGE} characters at most).`)
    if (!isUuid(b.id)) throw new HttpError(400, 'A conversation id is required.')
    if (chatLimit.blocked(r.userId)) throw new AiError(429, 'You are sending messages too quickly. Wait a moment and try again.', 'ai_rate_limited')
    const key = `${r.userId}:${b.id}`
    if (active.has(key)) throw new AiError(409, 'Sentry AI is still answering your last message.', 'ai_busy')

    // The thread is created here, owned by this person in this workspace, or it must already be.
    const existing = await ownThread(rt, b.id, r.resource, r.d.org.id)
    if (!existing) await rt.memory.saveThread({ thread: { id: b.id, resourceId: r.resource, title: text.replace(/\s+/g, ' ').slice(0, 60), metadata: { orgId: r.d.org.id }, createdAt: new Date(now()), updatedAt: new Date(now()) } })
    chatLimit.hit(r.userId); active.add(key)

    const abort = new AbortController(); res.on('close', () => { if (!res.writableFinished) abort.abort(); active.delete(key) })
    try {
      const requestContext = new RequestContext(); requestContext.set(SCOPE_KEY, r.scope)
      // Identity, workspace, memory and step limits are built here from the authenticated session. Nothing the browser sends can change them.
      const stream = await handleChatStream({
        mastra: rt.mastra, agentId: AGENT_ID, version: 'v7', sendReasoning: false, sendSources: false,
        params: { messages: [last] as never, memory: { thread: b.id, resource: r.resource }, requestContext, maxSteps: aiEnv().maxSteps, abortSignal: abort.signal },
        onError: e => { console.error('[ai] chat error:', e instanceof Error ? e.message : e); return 'Sentry AI could not finish that answer. Please try again.' },
      })
      pipeUIMessageStreamToResponse({ response: res, stream: stream as never })
    } catch (e) { active.delete(key); throw e }
    return undefined
  }))

  app.get('/api/orgs/:orgId/ai/proposals', auth, wrap((req, res) => {
    const r = resolve(req, res), p = runtime().proposals
    return { proposals: p.list(r.d.org.id, r.userId).map(x => ({ id: x.id, kind: x.kind, status: x.status, title: x.title, details: x.details, result: x.result, error: x.error, expiresAt: new Date(x.expiresAt).toISOString() })) }
  }))

  // Confirming is an ordinary authenticated write: membership, CURRENT role and plan are all re-checked, then the same service function as the normal form runs.
  app.post('/api/orgs/:orgId/ai/proposals/:id/confirm', auth, wrap(async (req, res) => {
    const r = resolve(req, res), p = await runtime().proposals.confirm(r.d, { orgId: r.d.org.id, userId: r.userId, userName: r.userName, role: r.role }, String(req.params.id))
    await store.save()
    return { proposal: { id: p.id, kind: p.kind, status: p.status, title: p.title, result: p.result }, workspace: svc.snapshot(store.db, store.db.orgs[r.d.org.id] ?? r.d) }
  }))
  app.post('/api/orgs/:orgId/ai/proposals/:id/dismiss', auth, wrap((req, res) => {
    const r = resolve(req, res), p = runtime().proposals.dismiss(r.d.org.id, r.userId, String(req.params.id))
    return { proposal: { id: p.id, kind: p.kind, status: p.status, title: p.title } }
  }))
}

export const newConversationId = () => crypto.randomUUID()
export type { ProposalKind }

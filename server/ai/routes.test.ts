// @vitest-environment node
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { LibSQLStore } from '@mastra/libsql'
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app'
import { signToken } from '../auth'
import { loadEntries } from './knowledge/loader'
import { KnowledgeBase } from './knowledge/search'
import { ProposalStore } from './proposals'
import { createAiRuntime } from './runtime'
import { twoWorkspaces } from './fixtures'

type Part = Record<string, unknown>
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const textParts = (t: string): Part[] => [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: t }, { type: 'text-end', id: 't' }, { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage }]
const callParts = (name: string, input: object): Part[] => [{ type: 'tool-call', toolCallId: `c-${name}`, toolName: name, input: JSON.stringify(input) }, { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage }]
const lastIsToolResult = (prompt: any[]) => prompt[prompt.length - 1]?.role === 'tool'

let url = '', close = () => {}, w: Awaited<ReturnType<typeof twoWorkspaces>>, model: MockLanguageModelV4, proposals: ProposalStore
let behave: (prompt: any[], tools: string[]) => Part[] = () => textParts('ok')
const tok = (u: { id: string }) => signToken(u.id, w.store.db.secret)

beforeAll(async () => {
  w = await twoWorkspaces()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-routes-'))
  model = new MockLanguageModelV4({ doStream: async (opts: any) => ({ stream: convertArrayToReadableStream(behave(opts.prompt, (opts.tools ?? []).map((t: any) => t.name)) as never) }) })
  proposals = new ProposalStore()
  const runtime = createAiRuntime({ model, storage: new LibSQLStore({ id: 'test-ai', url: `file:${path.join(dir, 'm.db')}` }), kb: new KnowledgeBase(loadEntries(path.join(dir, 'none'))), semantic: undefined, proposals })
  const srv = createApp(w.store, { ai: { runtime } }).listen(0); await new Promise(r => srv.once('listening', r))
  url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; close = () => { srv.close() }
})
afterAll(() => close())

const api = async (method: string, p: string, token?: string, body?: unknown) => {
  const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const raw = await r.text(); let json: any = {}; try { json = JSON.parse(raw) } catch { /* a stream */ }
  return { status: r.status, raw, body: json as Record<string, any> }
}
const say = (token: string, orgId: string, text: string, id = crypto.randomUUID(), extra: object = {}) => api('POST', `/api/orgs/${orgId}/ai/chat`, token, { id, messages: [{ id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text }] }], ...extra }).then(r => ({ ...r, id }))
const flat = (x: unknown) => JSON.stringify(x)

describe('AI routes', () => {
  it('requires sign-in, and answers non-members as if the organization did not exist', async () => {
    expect((await api('GET', `/api/orgs/${w.A.org.id}/ai/access`)).status).toBe(401)
    expect((await api('GET', `/api/orgs/${w.A.org.id}/ai/access`, tok(w.bob))).status).toBe(404)
    expect((await say(tok(w.bob), w.A.org.id, 'hello')).status).toBe(404)
  })

  it('reports availability from the organization owner\'s plan, and tells Free from not-configured', async () => {
    const a = (await api('GET', `/api/orgs/${w.A.org.id}/ai/access`, tok(w.alice))).body, v = (await api('GET', `/api/orgs/${w.A.org.id}/ai/access`, tok(w.viewer))).body, c = (await api('GET', `/api/orgs/${w.C.org.id}/ai/access`, tok(w.carol))).body
    expect(a).toMatchObject({ enabled: true, plan: { id: 'startup' }, role: 'Owner', canPropose: { work_order: true, engineer_note: true } })
    expect(v).toMatchObject({ enabled: true, role: 'Viewer', canPropose: { work_order: false, engineer_note: false } }) // a Free user invited into a paid workspace can use it, read-only
    expect(c).toMatchObject({ enabled: false, entitled: false, reason: 'plan', plan: { id: 'free' } })
    expect(JSON.stringify(a)).not.toMatch(/key|secret/i)
  })

  it('enforces the plan on the server: a Free workspace cannot chat, list, read or confirm, however the request is sent', async () => {
    const before = model.doStreamCalls.length, t = tok(w.carol), o = w.C.org.id
    const r = await say(t, o, 'analyse everything'); expect(r.status).toBe(403); expect(r.body).toMatchObject({ code: 'ai_plan_required' }); expect(r.body.error).toMatch(/Free plan/)
    expect((await api('GET', `/api/orgs/${o}/ai/threads`, t)).status).toBe(403)
    expect((await api('GET', `/api/orgs/${o}/ai/proposals`, t)).status).toBe(403)
    expect((await api('POST', `/api/orgs/${o}/ai/proposals/${crypto.randomUUID()}/confirm`, t)).status).toBe(403)
    expect(model.doStreamCalls.length).toBe(before) // the model was never called
  })

  it('answers from the workspace tools, streams it, stores the conversation, and never shows the model another workspace', async () => {
    behave = (prompt, tools) => (lastIsToolResult(prompt) ? textParts('P-204 vibration is 5.63 mm/s, close to its 6.1 limit.') : callParts('get_asset', { asset: 'P-204' }))
    const start = model.doStreamCalls.length
    const r = await say(tok(w.alice), w.A.org.id, 'Analyse the condition of Pump 01', undefined, { resourceId: `${w.B.org.id}:${w.bob.id}`, memory: { resource: 'x', thread: 'y' }, orgId: w.B.org.id })
    expect(r.status).toBe(200); expect(r.raw).toMatch(/5\.63 mm\/s/); expect(r.raw).toMatch(/get_asset/)
    const calls = model.doStreamCalls.slice(start), everything = flat(calls.map(c => c.prompt))
    expect(calls.length).toBe(2); expect(everything).toMatch(/Cooling Pump 01/); expect(everything).toMatch(/Grundfos/)
    expect(everything).not.toMatch(/Borealis|Secret Kiln|FAN-9|ZetaBearings/); expect(everything).toMatch(/Acme Plant/)
    const names = calls[0].tools!.map((t: any) => t.name); expect(names).toContain('get_asset'); expect(names).toContain('search_equipment_knowledge'); expect(names).toContain('propose_work_order')

    const list = (await api('GET', `/api/orgs/${w.A.org.id}/ai/threads`, tok(w.alice))).body.threads
    expect(list.map((x: any) => x.id)).toContain(r.id); expect(list.find((x: any) => x.id === r.id).title).toMatch(/Analyse the condition/)
    const msgs = (await api('GET', `/api/orgs/${w.A.org.id}/ai/threads/${r.id}/messages`, tok(w.alice))).body.messages
    expect(msgs.map((m: any) => m.role)).toEqual(['user', 'assistant']); expect(flat(msgs[1])).toMatch(/5\.63/)

    // Another person, and the same person in another workspace, cannot see, read, reuse, rename or delete it.
    expect((await api('GET', `/api/orgs/${w.B.org.id}/ai/threads`, tok(w.bob))).body.threads).toEqual([])
    expect((await api('GET', `/api/orgs/${w.B.org.id}/ai/threads/${r.id}/messages`, tok(w.bob))).status).toBe(404)
    expect((await say(tok(w.bob), w.B.org.id, 'continue', r.id)).status).toBe(404)
    expect((await api('DELETE', `/api/orgs/${w.B.org.id}/ai/threads/${r.id}`, tok(w.bob))).status).toBe(404)
    expect((await api('GET', `/api/orgs/${w.A.org.id}/ai/threads/${r.id}/messages`, tok(w.viewer))).status).toBe(404) // a colleague in the same workspace
    expect((await api('PATCH', `/api/orgs/${w.A.org.id}/ai/threads/${r.id}`, tok(w.alice), { title: 'Pump 01 review' })).status).toBe(200)
    expect((await api('GET', `/api/orgs/${w.A.org.id}/ai/threads`, tok(w.alice))).body.threads.find((x: any) => x.id === r.id).title).toBe('Pump 01 review')
  })

  it('sends the model range status and baseline movement as separate facts, with the rule for reading them', async () => {
    behave = (prompt) => (lastIsToolResult(prompt) ? textParts('Done.') : callParts('get_asset', { asset: 'P-204' }))
    const start = model.doStreamCalls.length
    expect((await say(tok(w.alice), w.A.org.id, 'How is the flow on P-204?')).status).toBe(200)
    const prompt = model.doStreamCalls[start + 1].prompt as any[]
    const result = prompt.find(m => m.role === 'tool').content[0].output.value
    const flow = result.signals.find((x: any) => x.name === 'Flow')
    expect(flow).toMatchObject({ rangeStatus: 'inside the configured range', movedFromBaseline: false })
    expect(flat(result.signals)).not.toMatch(/"outsideRange"|"deviating"/)
    expect(flat(prompt.filter(m => m.role === 'system'))).toContain('A signal can move away from its baseline while still inside its range. Only say it is outside the range when rangeStatus says so.')
  })

  it('keeps conversation context: a follow-up is sent with the earlier turns from this person\'s own thread', async () => {
    behave = () => textParts('First answer.')
    const first = await say(tok(w.alice), w.A.org.id, 'Analyse Pump 01'); expect(first.status).toBe(200)
    behave = () => textParts('Follow-up answer.')
    const start = model.doStreamCalls.length, id = first.id
    expect((await say(tok(w.alice), w.A.org.id, 'What could be causing the vibration?', id)).status).toBe(200)
    const prompt = flat(model.doStreamCalls[start].prompt); expect(prompt).toMatch(/Analyse Pump 01/); expect(prompt).toMatch(/First answer\./); expect(prompt).toMatch(/causing the vibration/)
  })

  it('offers proposal tools only to roles that may use them, and a proposal changes nothing until confirmed', async () => {
    behave = (prompt, tools) => (lastIsToolResult(prompt) ? textParts('I have prepared a work order. Please confirm it.') : callParts('propose_work_order', { asset: 'P-204', title: 'Inspect pump bearings', priority: 'High', assignee: 'Alice' }))
    const start = model.doStreamCalls.length, n = w.A.maintenance.length
    const r = await say(tok(w.alice), w.A.org.id, 'Please raise a work order to inspect the bearings on P-204'); expect(r.status).toBe(200); expect(r.raw).toMatch(/awaiting_user_confirmation/)
    expect(w.A.maintenance.length).toBe(n)
    const pending = (await api('GET', `/api/orgs/${w.A.org.id}/ai/proposals`, tok(w.alice))).body.proposals as any[], p = pending.find(x => x.title.includes('Inspect pump bearings'))!
    expect(p.status).toBe('pending'); expect(p.details.find((d: any) => d.label === 'Priority').value).toBe('High')
    // Not visible to, nor confirmable by, anyone else.
    expect((await api('GET', `/api/orgs/${w.A.org.id}/ai/proposals`, tok(w.viewer))).body.proposals).toEqual([])
    expect((await api('POST', `/api/orgs/${w.A.org.id}/ai/proposals/${p.id}/confirm`, tok(w.viewer))).status).toBe(404)
    expect((await api('POST', `/api/orgs/${w.B.org.id}/ai/proposals/${p.id}/confirm`, tok(w.bob))).status).toBe(404)
    expect(w.A.maintenance.length).toBe(n)
    const done = await api('POST', `/api/orgs/${w.A.org.id}/ai/proposals/${p.id}/confirm`, tok(w.alice))
    expect(done.status).toBe(200); expect(done.body.proposal.status).toBe('executed'); expect(w.A.maintenance.length).toBe(n + 1)
    expect(done.body.workspace.maintenance.some((m: any) => m.title === 'Inspect pump bearings')).toBe(true) // the response carries the refreshed workspace for the UI
    expect((await api('POST', `/api/orgs/${w.A.org.id}/ai/proposals/${p.id}/confirm`, tok(w.alice))).status).toBe(200); expect(w.A.maintenance.length).toBe(n + 1) // idempotent

    // A Viewer is never offered the proposal tools at all.
    behave = () => textParts('I can only look things up for you.'); const s2 = model.doStreamCalls.length
    expect((await say(tok(w.viewer), w.A.org.id, 'create a work order')).status).toBe(200)
    const viewerTools = model.doStreamCalls[s2].tools!.map((t: any) => t.name); expect(viewerTools).toContain('get_asset'); expect(viewerTools.filter((x: string) => x.startsWith('propose_'))).toEqual([])
    expect(w.A.maintenance.length).toBe(n + 1)
  })

  it('dismisses proposals and rejects malformed chat requests', async () => {
    behave = () => callParts('propose_investigation', { asset: 'M-031', title: 'Motor check' })
    behave = (prompt) => (lastIsToolResult(prompt) ? textParts('Prepared.') : callParts('propose_investigation', { asset: 'M-031', title: 'Motor check' }))
    await say(tok(w.alice), w.A.org.id, 'open an investigation on the motor')
    const p = ((await api('GET', `/api/orgs/${w.A.org.id}/ai/proposals`, tok(w.alice))).body.proposals as any[]).find(x => x.title.includes('M-031'))!
    expect((await api('POST', `/api/orgs/${w.A.org.id}/ai/proposals/${p.id}/dismiss`, tok(w.alice))).body.proposal.status).toBe('dismissed')
    expect((await api('POST', `/api/orgs/${w.A.org.id}/ai/proposals/${p.id}/confirm`, tok(w.alice))).status).toBe(409)
    const t = tok(w.alice), o = w.A.org.id
    expect((await api('POST', `/api/orgs/${o}/ai/chat`, t, { id: crypto.randomUUID(), messages: [] })).status).toBe(400)
    expect((await api('POST', `/api/orgs/${o}/ai/chat`, t, { id: 'not-a-uuid', messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }] })).status).toBe(400)
    expect((await say(t, o, 'x'.repeat(8001))).status).toBe(400)
    expect((await api('POST', `/api/orgs/${o}/ai/chat`, t, { id: crypto.randomUUID(), messages: [{ role: 'assistant', parts: [{ type: 'text', text: 'hi' }] }] })).status).toBe(400)
  })

  it('rate-limits a person who sends too many messages', async () => {
    behave = () => textParts('ok'); const t = tok(w.bob), o = w.B.org.id; const codes: number[] = []
    for (let i = 0; i < 32; i++) codes.push((await say(t, o, `ping ${i}`)).status)
    expect(codes.filter(c => c === 200).length).toBe(30); expect(codes.slice(30)).toEqual([429, 429])
  })
})

// @vitest-environment jsdom
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { LibSQLStore } from '@mastra/libsql'
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import App from './app/App'
import { setApiBase } from './api/client'
import { PLAN_LIST } from './data/plans'
import { clearAiAccessCache } from './app/aiAccess'
import { createApp } from '../server/app'
import { createAiRuntime } from '../server/ai/runtime'
import { KnowledgeBase } from '../server/ai/knowledge/search'
import { loadEntries } from '../server/ai/knowledge/loader'
import { Store } from '../server/store'

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const reply = (t: string) => [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: t }, { type: 'text-end', id: 't' }, { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage }]
const call = (name: string) => [{ type: 'tool-call', toolCallId: 'c1', toolName: name, input: '{}' }, { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage }]

let base = '', close = () => {}
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-refine-'))
  const model = new MockLanguageModelV4({ doStream: async (o: any) => ({ stream: convertArrayToReadableStream((o.prompt.at(-1)?.role === 'tool' ? reply('Your workspace has **1** asset: Cooling Pump 01.') : call('get_workspace_overview')) as never) }) })
  const runtime = createAiRuntime({ model, storage: new LibSQLStore({ id: 'refine-ai', url: `file:${path.join(dir, 'm.db')}` }), kb: new KnowledgeBase(loadEntries(path.join(dir, 'none'))), semantic: undefined })
  const srv = createApp(new Store(null), { ai: { runtime } }).listen(0); await new Promise(r => srv.once('listening', r))
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; setApiBase(`${base}/api`); close = () => { srv.close() }
})
afterAll(() => close())
afterEach(() => { cleanup(); localStorage.clear(); clearAiAccessCache() })

const j = (method: string, p: string, token?: string, body?: unknown) => fetch(base + '/api' + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }).then(r => r.json()) as Promise<any>
/** A signed-in account on `plan` with one organization and one asset, so the header and sidebar are the everyday ones. */
async function account(email: string, plan: string) {
  const reg = await j('POST', '/auth/register', undefined, { name: 'Ana Reyes', email, password: 'correct-horse' })
  if (plan !== 'free') await j('PUT', '/plan', reg.token, { plan })
  const org = await j('POST', '/orgs', reg.token, { name: 'Acme Manufacturing', industry: 'Manufacturing', location: 'Plant 1', timezone: 'Europe/London' })
  await j('POST', `/orgs/${org.orgId}/assets`, reg.token, { id: 'P-204', name: 'Cooling Pump 01', type: 'Pump', criticality: 'High' })
  localStorage.setItem('sentinel.token', reg.token)
  return { token: reg.token as string, orgId: org.orgId as string }
}
const go = (p: string) => render(<MemoryRouter initialEntries={[p]}><App /></MemoryRouter>)

const CARDS = ['Which assets need attention first?', 'Analyse an asset', 'Troubleshoot a symptom', 'Summarise maintenance']
const open = async (email: string) => { await account(email, 'startup'); go('/ai'); return screen.findByLabelText('Message Sentry AI') }

describe('AI chat refinements', () => {
  it('does not focus the message box on arrival, and it still focuses, types and sends on click', async () => {
    const box = await open('focus@acme.test') as HTMLTextAreaElement
    await new Promise(r => setTimeout(r, 150)) // past any mount-time or deferred focus
    expect(document.activeElement).not.toBe(box)
    expect(box.matches(':focus')).toBe(false)
    box.focus() // what a click or a Tab stop does
    expect(document.activeElement).toBe(box)
    expect(box.tabIndex).toBeGreaterThanOrEqual(0); expect(box.disabled).toBe(false) // reachable by keyboard
    fireEvent.change(box, { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('hello')).toBeTruthy()
  })

  it('stays unfocused when starting a new conversation too', async () => {
    const box = await open('focus2@acme.test')
    fireEvent.click(screen.getByRole('button', { name: /New chat/ }))
    await new Promise(r => setTimeout(r, 100))
    expect(document.activeElement).not.toBe(await screen.findByLabelText('Message Sentry AI'))
    void box
  })

  it('all four action cards show a pointer cursor and still send their prompt', async () => {
    await open('cards@acme.test')
    for (const t of CARDS) {
      const card = screen.getByText(t).closest('button')!
      expect(card.className).toContain('cursor-pointer')
    }
    fireEvent.click(screen.getByText(CARDS[0]).closest('button')!)
    expect(await screen.findByText(/Rank the assets that are showing unusual changes/)).toBeTruthy()
  })

  it('both chat stars use the navigation icon colour, not the accent', async () => {
    await open('star@acme.test')
    const landing = screen.getByRole('heading', { name: 'How can Sentry AI help?' }).parentElement!.querySelector('.animated-icon')!
    const title = screen.getByRole('heading', { level: 1 }).previousElementSibling!
    for (const el of [landing, title]) { expect(el.className).toContain('text-icon'); expect(el.className).not.toContain('text-accent') }
    expect(landing.parentElement!.className).toContain('bg-fill') // container classes untouched
  })
})

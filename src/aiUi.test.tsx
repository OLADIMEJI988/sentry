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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-ui-'))
  const model = new MockLanguageModelV4({ doStream: async (o: any) => ({ stream: convertArrayToReadableStream((o.prompt.at(-1)?.role === 'tool' ? reply('Your workspace has **1** asset: Cooling Pump 01.') : call('get_workspace_overview')) as never) }) })
  const runtime = createAiRuntime({ model, storage: new LibSQLStore({ id: 'ui-ai', url: `file:${path.join(dir, 'm.db')}` }), kb: new KnowledgeBase(loadEntries(path.join(dir, 'none'))), semantic: undefined })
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
const header = () => screen.getByRole('button', { name: 'Notifications' }).parentElement!

describe('Sentry AI in the interface', () => {
  it('Free plan: shows the upgrade banner and no working chat, and Upgrade leads to Billing', async () => {
    await account('free@acme.test', 'free'); go('/assets')
    const banner = await screen.findByRole('group', { name: 'Sentry AI' })
    expect(within(banner).getByText('Unlock Sentry AI')).toBeTruthy()
    expect(within(banner).getByText(/intelligent equipment insights, maintenance assistance and AI-powered conversations when you upgrade your plan/)).toBeTruthy()
    const up = within(banner).getByRole('link', { name: 'Upgrade' }); expect(up.getAttribute('href')).toBe('/billing')
    expect(screen.getByRole('button', { name: /Sentry AI \(available on paid plans\)/ })).toBeTruthy()
    expect(screen.queryByText('Meet Sentry AI.')).toBeNull()
    fireEvent.click(up); expect(await screen.findByRole('heading', { name: 'Billing' })).toBeTruthy()
  })

  it('Free plan: the chat address does not open the chat', async () => {
    await account('free2@acme.test', 'free'); go('/ai')
    expect(await screen.findByRole('heading', { name: 'Billing' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.queryByLabelText('Message Sentry AI')).toBeNull()
  })

  it('paid plan: the star is the last header action, after search and notifications, with no upgrade banner', async () => {
    await account('startup@acme.test', 'startup'); go('/assets')
    const star = await screen.findByRole('button', { name: 'Open Sentry AI' })
    expect(screen.queryByRole('group', { name: 'Sentry AI' })).toBeNull()
    const bell = screen.getByRole('button', { name: 'Notifications' }), bar = bell.closest('div')!
    const order = [...bar.querySelectorAll('input, button')].filter(e => e === bell || e === star || (e as HTMLElement).tagName === 'INPUT' || e.getAttribute('aria-label') === 'Open Sentry AI')
    expect(order.at(-1)).toBe(star); expect(order.indexOf(bell)).toBeLessThan(order.indexOf(star))
    expect(bell.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(header().lastElementChild?.contains(star) || header().contains(star)).toBe(true)
  })

  it('paid plan: shows the introduction once, points at the star, and stays dismissed', async () => {
    await account('intro@acme.test', 'growth'); const first = go('/assets')
    const intro = await screen.findByRole('status', { name: 'Meet Sentry AI' })
    expect(intro.textContent).toMatch(/Click here to start exploring your intelligent maintenance assistant/)
    expect(intro.parentElement?.contains(screen.getByRole('button', { name: 'Open Sentry AI' }))).toBe(true) // anchored to the star
    fireEvent.click(within(intro).getByRole('button', { name: 'Dismiss' })); expect(screen.queryByRole('status', { name: 'Meet Sentry AI' })).toBeNull()
    first.unmount(); go('/assets'); await screen.findByRole('button', { name: 'Open Sentry AI' })
    expect(screen.queryByRole('status', { name: 'Meet Sentry AI' })).toBeNull() // not shown again on the next visit
  })

  it('paid plan: opens the chat workspace, answers from workspace data, lists the conversation', async () => {
    await account('chat@acme.test', 'startup'); go('/assets')
    fireEvent.click(await screen.findByRole('button', { name: 'Open Sentry AI' }, { timeout: 5000 }))
    expect(await screen.findByRole('heading', { name: 'How can Sentry AI help?' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.getByRole('button', { name: /New chat/ })).toBeTruthy(); expect(screen.getByText('Recent Chats')).toBeTruthy()
    const box = screen.getByLabelText('Message Sentry AI')
    fireEvent.change(box, { target: { value: 'What do we have registered?' } }); fireEvent.keyDown(box, { key: 'Enter' })
    expect(await screen.findByText('What do we have registered?', undefined, { timeout: 5000 })).toBeTruthy()
    expect(await screen.findByText(/Cooling Pump 01\./, undefined, { timeout: 8000 })).toBeTruthy()
    expect(screen.getByText('Workspace overview')).toBeTruthy() // the evidence trail: what was looked at
    expect(document.querySelector('.ai-prose strong')?.textContent).toBe('1') // Markdown is rendered
    await waitFor(() => expect(screen.getAllByText('What do we have registered?').length).toBeGreaterThan(1)) // also in Recent Chats
  }, 15000)

  it('Billing lists Sentry AI chat on Startup, Growth and Enterprise only, and prices and limits are untouched', async () => {
    await account('bill@acme.test', 'free'); go('/billing')
    await screen.findByRole('heading', { name: 'Billing' })
    const card = (id: string) => document.getElementById(`plan-${id}`)!.closest('[aria-labelledby]') as HTMLElement
    for (const id of ['startup', 'growth', 'enterprise']) expect(within(card(id)).getByText('Sentry AI chat')).toBeTruthy()
    expect(within(card('free')).queryByText('Sentry AI chat')).toBeNull()
    expect(screen.getAllByText('Sentry AI chat')).toHaveLength(3)
    expect(PLAN_LIST.map(p => [p.id, p.monthlyPrice, p.limits.organizations, p.limits.members])).toEqual([['free', 0, 1, 2], ['startup', 29, 3, 3], ['growth', 99, 10, 15], ['enterprise', 299, 50, 100]])
  })
})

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-recent-'))
  const model = new MockLanguageModelV4({ doStream: async (o: any) => ({ stream: convertArrayToReadableStream((o.prompt.at(-1)?.role === 'tool' ? reply('Your workspace has **1** asset: Cooling Pump 01.') : call('get_workspace_overview')) as never) }) })
  const runtime = createAiRuntime({ model, storage: new LibSQLStore({ id: 'recent-ai', url: `file:${path.join(dir, 'm.db')}` }), kb: new KnowledgeBase(loadEntries(path.join(dir, 'none'))), semantic: undefined })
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

/** Two conversations in the list: sends one message, starts a new chat, sends another. */
async function twoChats(email: string) {
  await account(email, 'startup'); go('/ai')
  const send = async (text: string) => {
    fireEvent.change(await screen.findByLabelText('Message Sentry AI'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText(/Your workspace has/, undefined, { timeout: 8000 })
  }
  await send('First question here'); await waitFor(() => expect(screen.getByRole('button', { name: /More actions for First question here/ })).toBeTruthy(), { timeout: 8000 })
  fireEvent.click(screen.getByRole('button', { name: /New chat/ }))
  await waitFor(() => expect(screen.queryByText(/Your workspace has/)).toBeNull())
  await send('Second question here'); await waitFor(() => expect(screen.getByRole('button', { name: /More actions for Second question here/ })).toBeTruthy(), { timeout: 8000 })
}
const dots = (t: string) => screen.getByRole('button', { name: `More actions for ${t}` })
const row = (t: string) => screen.getByRole('button', { name: t }).parentElement as HTMLElement

describe('Recent chats', () => {
  it('shows a three-dot trigger on every row (no hover needed) and no hover-only edit/delete icons', async () => {
    await twoChats('dots@acme.test')
    expect(dots('First question here')).toBeTruthy(); expect(dots('Second question here')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull(); expect(screen.queryByRole('button', { name: /^Delete First/ })).toBeNull()
    expect(dots('First question here').className).not.toMatch(/\bhidden\b/)
  })

  it('opens a menu with Edit and Delete, only one menu at a time, and closes on outside press and Escape', async () => {
    await twoChats('menu@acme.test')
    fireEvent.click(dots('First question here'))
    expect(screen.getAllByRole('menuitem').map(e => e.textContent)).toEqual(['Edit', 'Delete'])
    fireEvent.mouseDown(dots('Second question here')); fireEvent.click(dots('Second question here'))
    expect(screen.getAllByRole('menu')).toHaveLength(1); expect(screen.getByRole('menu', { name: /Second question here/ })).toBeTruthy()
    fireEvent.mouseDown(document.body); expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(dots('First question here')); fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull(); expect(document.activeElement).toBe(dots('First question here'))
  })

  it('Edit closes the menu, renames in a box of the same height, Enter saves and Escape cancels', async () => {
    await twoChats('edit@acme.test')
    const before = row('First question here').className
    fireEvent.click(dots('First question here')); fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.queryByRole('menu')).toBeNull()
    const input = screen.getByLabelText('Conversation title') as HTMLInputElement
    expect(document.activeElement).toBe(input)
    // Same fixed height as the idle row; the border is an inset ring (takes no space) and there is no per-state margin.
    const box = input.parentElement!
    expect(box.className).toContain('h-8'); expect(before).toContain('h-8')
    expect(box.className).toContain('ring-inset'); expect(box.className).not.toMatch(/\bm[ytb]?-/); expect(before).not.toMatch(/\bm[ytb]?-/)
    fireEvent.change(input, { target: { value: 'Renamed chat' } }); fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'First question here' })).toBeTruthy()
    fireEvent.click(dots('First question here')); fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    const again = screen.getByLabelText('Conversation title'); fireEvent.change(again, { target: { value: 'Renamed chat' } }); fireEvent.keyDown(again, { key: 'Enter' })
    expect(await screen.findByRole('button', { name: 'Renamed chat' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Second question here' })).toBeTruthy()
  })

  it('Delete asks first; Cancel leaves it; confirming removes only that conversation', async () => {
    await twoChats('del@acme.test')
    fireEvent.click(dots('First question here')); fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(screen.queryByRole('menu')).toBeNull()
    let dlg = await screen.findByRole('dialog', { name: 'Delete conversation' })
    expect(within(dlg).getByText(/Are you sure you want to delete/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'First question here' })).toBeTruthy() // not deleted yet
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete conversation' })).toBeNull())
    expect(screen.getByRole('button', { name: 'First question here' })).toBeTruthy()
    fireEvent.click(dots('First question here')); fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    dlg = await screen.findByRole('dialog', { name: 'Delete conversation' })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'First question here' })).toBeNull(), { timeout: 5000 })
    expect(screen.getByRole('button', { name: 'Second question here' })).toBeTruthy()
  })

  it('keeps one gap between rows via the list, and New chat is the same height as Search', async () => {
    await twoChats('layout@acme.test')
    const nav = screen.getByRole('navigation', { name: 'Recent chats' })
    expect(nav.className).toContain('gap-1')
    const newChat = screen.getByRole('button', { name: /New chat/ }), search = screen.getByPlaceholderText('Search')
    expect(newChat.className).not.toMatch(/btn-(sm|xs)/) // the 32px control
    expect(search.className).toContain('field-sm') // the 32px field
  })
})

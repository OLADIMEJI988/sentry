import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Agent } from '@mastra/core/agent'
import { Mastra } from '@mastra/core/mastra'
import { LibSQLStore } from '@mastra/libsql'
import { Memory } from '@mastra/memory'
import { PostgresStore } from '@mastra/pg'
import type { MastraCompositeStore } from '@mastra/core/storage'
import { instructionsFor } from './agent'
import { KnowledgeBase, type SemanticRanker } from './knowledge/search'
import { createKbVector, semanticRanker } from './knowledge/vector'
import { ProposalStore } from './proposals'
import { SCOPE_KEY, type Scope } from './scope'
import { buildTools } from './tools'

export const AGENT_ID = 'sentryAssistant'
export const DEFAULT_MODEL = 'anthropic/claude-sonnet-5-5'

/** The environment variable holding the API key for a 'provider/model' id. */
const providerKeyVar = (model: string) => ({ google: 'GOOGLE_GENERATIVE_AI_API_KEY', openai: 'OPENAI_API_KEY' } as Record<string, string>)[model.split('/')[0]] ?? 'ANTHROPIC_API_KEY'

/** Provider settings. The keys are read from the server's environment only and are never sent to a browser. */
export const aiEnv = () => ({
  model: process.env.AI_MODEL?.trim() || DEFAULT_MODEL,
  chatKeyPresent: Boolean(process.env[providerKeyVar(process.env.AI_MODEL?.trim() || DEFAULT_MODEL)]?.trim()),
  maxSteps: Math.min(15, Math.max(2, Number(process.env.AI_MAX_STEPS) || 8)),
})

/** libSQL creates the database file but not its folder, so a fresh checkout (server/data/ is git-ignored) fails with "Unable to open connection". */
export function ensureLocalDir(url: string) {
  if (!url.startsWith('file:')) return
  const file = url.slice(5).replace(/^\/\//, '').split('?')[0]
  if (file && file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
}

/** Memory and vector storage: PostgreSQL (own schema) when Sentry runs on PostgreSQL, otherwise a local libSQL file. */
export function createAiStorage(): MastraCompositeStore {
  const kind = (process.env.STORE ?? '').trim().toLowerCase()
  if ((kind === 'postgres' || kind === 'postgresql') && process.env.DATABASE_URL) return new PostgresStore({ id: 'sentry-ai-storage', connectionString: process.env.DATABASE_URL, schemaName: 'sentry_ai' })
  const url = process.env.AI_STORAGE_URL ?? 'file:server/data/mastra.db'
  ensureLocalDir(url)
  return new LibSQLStore({ id: 'sentry-ai-storage', url })
}

/** One conversation memory per (organization, person): a thread can never be read from another workspace or by another user. */
export const resourceIdOf = (orgId: string, userId: string) => `${orgId}:${userId}`

export interface AiRuntimeOptions { model?: unknown; storage?: MastraCompositeStore; kb?: KnowledgeBase; semantic?: SemanticRanker | undefined; proposals?: ProposalStore }

export function createAiRuntime(o: AiRuntimeOptions = {}) {
  const storage = o.storage ?? createAiStorage(), kb = o.kb ?? new KnowledgeBase()
  const semantic = 'semantic' in o ? o.semantic : (() => { try { return semanticRanker(createKbVector()) } catch { return undefined } })()
  const proposals = o.proposals ?? new ProposalStore()
  const { forRole } = buildTools({ kb, semantic, proposals })
  // History only. Semantic recall and working memory are off so nothing a person says is ever shared outside their own thread.
  const memory = new Memory({ storage, options: { lastMessages: 40, semanticRecall: false, workingMemory: { enabled: false }, generateTitle: false } })
  const agent = new Agent({
    id: AGENT_ID, name: 'Mastra AI',
    instructions: ({ requestContext }) => { const s = requestContext.get(SCOPE_KEY) as (Scope & { orgName?: string; timezone?: string }) | undefined; return instructionsFor({ userName: s?.userName ?? 'the user', role: s?.role ?? 'Viewer', orgName: s?.d.org.name ?? 'this workspace', timezone: s?.d.org.timezone ?? 'UTC' }, new Date(s?.now() ?? Date.now())) },
    model: (o.model ?? aiEnv().model) as never,
    tools: ({ requestContext }) => forRole(((requestContext.get(SCOPE_KEY) as Scope | undefined)?.role) ?? 'Viewer') as never,
    memory,
  })
  const mastra = new Mastra({ agents: { [AGENT_ID]: agent }, storage })
  return { mastra, agent, memory, proposals, kb, semanticEnabled: Boolean(semantic), newThreadId: () => crypto.randomUUID() }
}
export type AiRuntime = ReturnType<typeof createAiRuntime>

import { buildInsights, type Insights } from '../../src/analysis/insights'
import type { OrgData } from '../store'

/**
 * Everything the AI may see or do for ONE request: one organization, one person, one role.
 *
 * It deliberately holds the single organization's data (`d`) and no reference to the database as a whole, so no tool built on a
 * Scope can reach another workspace even by mistake. It is created on the server after the caller has been authenticated, has been
 * found in the organization's member list and the organization's plan includes the AI (see routes.ts); nothing in it comes from
 * the request body.
 */
export interface Scope {
  readonly orgId: string
  readonly userId: string
  readonly userName: string
  readonly role: string
  /** The organization's own data, read live from the working copy the rest of the API uses: never a snapshot or a copy. */
  readonly d: OrgData
  /** Display names of this organization's members only (for assignee names and note authors). */
  readonly people: ReadonlyMap<string, { name: string; role: string }>
  /** The same assessment the web app shows, computed once per request from the live data. */
  insights(): Insights
  now(): number
}

export function makeScope(args: { orgId: string; userId: string; userName: string; role: string; d: OrgData; people: Map<string, { name: string; role: string }>; now?: () => number }): Scope {
  const now = args.now ?? Date.now
  let cached: Insights | undefined
  return {
    orgId: args.orgId, userId: args.userId, userName: args.userName, role: args.role, d: args.d, people: args.people, now,
    insights() { return (cached ??= buildInsights({ assets: args.d.assets, readings: args.d.readings, analyses: args.d.analyses, investigations: args.d.investigations, maintenance: args.d.maintenance }, now())) },
  }
}

/** Key under which a request's Scope travels in Mastra's RequestContext. Set only by routes.ts, read only by tools. */
export const SCOPE_KEY = 'sentry.scope'

import { tidyAiPlain } from '../../src/analysis/aiText'
import crypto from 'node:crypto'
import { can, type Cap } from '../../src/data/permissions'
import * as svc from '../service'
import { HttpError } from '../service'
import type { OrgData } from '../store'
import { resolveAsset } from './data'
import type { Scope } from './scope'

/**
 * How the assistant "does things" without being trusted to.
 *
 * The model never changes data. A tool call only records a PROPOSAL: a validated, human-readable description of one change.
 * The person sees it as a card in the chat and presses Confirm; that request goes to a normal authenticated API route which
 *   1. re-checks their membership and their CURRENT role against the same capability table the rest of the app uses,
 *   2. re-validates the proposal against the live data, and
 *   3. runs the same service function the ordinary form calls (svc.addNote, svc.addMaintenance, svc.openInvestigation).
 * So the assistant can never do something the person could not do by hand, a prompt injection hidden in a note can at worst
 * leave an unconfirmed proposal, and Mastra's own tool-approval switch is not what the safety rests on.
 */

export type ProposalKind = 'engineer_note' | 'work_order' | 'open_investigation'
export type ProposalStatus = 'pending' | 'executed' | 'dismissed' | 'failed' | 'expired'

export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const
const CAP_FOR: Record<ProposalKind, Cap> = { engineer_note: 'notes', work_order: 'investigate', open_investigation: 'investigate' }
export const canPropose = (kind: ProposalKind, role: string) => can(CAP_FOR[kind], role)

export interface Proposal {
  id: string; orgId: string; userId: string; kind: ProposalKind; status: ProposalStatus
  /** One line for the card: what will happen if confirmed. */
  title: string
  /** Labelled facts for the card, exactly what will be written. */
  details: { label: string; value: string }[]
  payload: Record<string, unknown>
  createdAt: number; expiresAt: number
  result?: string; error?: string
}

const TTL = 30 * 60_000, MAX_PENDING_PER_USER = 10
const bad = (m: string) => new HttpError(400, m)
const text = (v: unknown, label: string, max: number) => { if (typeof v !== 'string' || !v.trim()) throw bad(`${label} is required`); if (v.trim().length > max) throw bad(`${label} is too long (${max} characters at most)`); return tidyAiPlain(v.trim()) }

export class ProposalStore {
  private items = new Map<string, Proposal>()
  constructor(private now: () => number = Date.now) {}

  private sweep() { for (const [k, p] of this.items) if (this.now() > p.expiresAt + TTL) this.items.delete(k); for (const p of this.items.values()) if (p.status === 'pending' && this.now() > p.expiresAt) p.status = 'expired' }

  /** Validates against the live data and stores a pending proposal. Throws HttpError(400) with a message the model can act on. */
  propose(s: Scope, kind: ProposalKind, input: Record<string, unknown>): Proposal {
    this.sweep()
    if (!canPropose(kind, s.role)) throw new HttpError(403, `Your role (${s.role}) cannot do this in Sentry, so it cannot be proposed either.`)
    if ([...this.items.values()].filter(p => p.userId === s.userId && p.orgId === s.orgId && p.status === 'pending').length >= MAX_PENDING_PER_USER) throw bad('Too many proposals are waiting for confirmation. Ask the user to confirm or dismiss some first.')
    const base = { id: crypto.randomUUID(), orgId: s.orgId, userId: s.userId, status: 'pending' as const, createdAt: this.now(), expiresAt: this.now() + TTL }
    let p: Proposal
    if (kind === 'engineer_note') {
      const inv = findInvestigation(s, text(input.investigation, 'investigation', 200)), body = text(input.text, 'Note text', 2000)
      p = { ...base, kind, title: `Add an engineer note to "${inv.title}"`, details: [{ label: 'Investigation', value: `${inv.title} (${inv.assetId})` }, { label: 'Author', value: s.userName }, { label: 'Note', value: body }], payload: { investigationId: inv.id, text: body } }
    } else if (kind === 'work_order') {
      const a = need(resolveAsset(s, text(input.asset, 'asset', 100)), 'asset'), title = text(input.title, 'Title', 200)
      const priority = input.priority === undefined ? 'Medium' : String(input.priority)
      if (!(PRIORITIES as readonly string[]).includes(priority)) throw bad(`priority must be one of: ${PRIORITIES.join(', ')}`)
      const assignee = typeof input.assignee === 'string' && input.assignee.trim() ? input.assignee.trim() : undefined
      if (assignee && ![...s.people.values()].some(x => x.name.toLowerCase() === assignee.toLowerCase())) throw bad(`"${assignee}" is not a member of this organization. Members: ${[...s.people.values()].map(x => x.name).join(', ')}`)
      const description = typeof input.description === 'string' && input.description.trim() ? text(input.description, 'Description', 2000) : undefined
      const invRef = typeof input.investigation === 'string' && input.investigation.trim() ? findInvestigation(s, input.investigation) : undefined
      p = { ...base, kind, title: `Create work order "${title}" for ${a.id}`, details: [{ label: 'Asset', value: `${a.name} (${a.id})` }, { label: 'Title', value: title }, { label: 'Priority', value: priority }, ...(assignee ? [{ label: 'Assignee', value: assignee }] : []), ...(description ? [{ label: 'Description', value: description }] : []), ...(invRef ? [{ label: 'Linked investigation', value: invRef.title }] : [])], payload: { assetId: a.id, title, priority, assignee, description, investigationId: invRef?.id } }
    } else {
      const a = need(resolveAsset(s, text(input.asset, 'asset', 100)), 'asset'), title = text(input.title, 'Title', 200)
      const open = s.d.investigations.find(i => i.assetId === a.id && i.status !== 'Resolved' && i.status !== 'Closed')
      p = { ...base, kind, title: open ? `${a.id} already has an open investigation` : `Open an investigation on ${a.id}`, details: [{ label: 'Asset', value: `${a.name} (${a.id})` }, { label: 'Title', value: title }, ...(open ? [{ label: 'Note', value: `"${open.title}" is already open for this asset, so confirming will keep that one rather than create a second.` }] : [])], payload: { assetId: a.id, title } }
    }
    this.items.set(p.id, p); return p
  }

  /** A person's own proposals in one organization. Anyone else's (or another organization's) are invisible. */
  get(orgId: string, userId: string, id: string): Proposal | undefined { this.sweep(); const p = this.items.get(id); return p && p.orgId === orgId && p.userId === userId ? p : undefined }
  list(orgId: string, userId: string): Proposal[] { this.sweep(); return [...this.items.values()].filter(p => p.orgId === orgId && p.userId === userId).sort((a, b) => b.createdAt - a.createdAt) }

  dismiss(orgId: string, userId: string, id: string) {
    const p = this.get(orgId, userId, id); if (!p) throw new HttpError(404, 'Proposal not found')
    if (p.status === 'pending') p.status = 'dismissed'; return p
  }

  /**
   * Runs a confirmed proposal. `role` is the person's role in the organization RIGHT NOW (read from the member list by the route),
   * `d` is the live organization data. The caller saves the store afterwards.
   */
  async confirm(d: OrgData, who: { orgId: string; userId: string; userName: string; role: string }, id: string): Promise<Proposal> {
    const p = this.get(who.orgId, who.userId, id); if (!p) throw new HttpError(404, 'Proposal not found')
    if (p.status === 'executed') return p // idempotent: a double click does not do it twice
    if (p.status !== 'pending') throw new HttpError(409, p.status === 'expired' ? 'This proposal expired. Ask the assistant again.' : `This proposal was ${p.status}.`)
    if (!canPropose(p.kind, who.role)) { p.status = 'failed'; p.error = `Your role (${who.role}) can no longer do this.`; throw new HttpError(403, p.error) }
    p.status = 'executed' // claimed before running, so two simultaneous confirmations cannot both execute
    try {
      const x = p.payload as Record<string, string | undefined>
      if (p.kind === 'engineer_note') { svc.addNote(d, x.investigationId!, who.userName, { text: x.text }); p.result = 'Note added.' }
      else if (p.kind === 'work_order') { svc.addMaintenance(d, { assetId: x.assetId, title: x.title, priority: x.priority, assignee: x.assignee, description: x.description, investigationId: x.investigationId }); p.result = 'Work order created (status: Scheduled).' }
      else { const inv = svc.openInvestigation(d, { assetId: x.assetId, title: x.title }); p.result = inv.title === x.title ? 'Investigation opened.' : `Kept the existing open investigation "${inv.title}".` }
    } catch (e) { p.status = 'failed'; p.error = e instanceof Error ? e.message : 'Could not complete this change.'; throw e }
    return p
  }
}

const need = (r: ReturnType<typeof resolveAsset>, what: string) => { if (!r.asset) throw bad(`No ${what} matches that name in this workspace.${r.suggestions.length ? ` Did you mean: ${r.suggestions.join(', ')}?` : ''}`); return r.asset }
function findInvestigation(s: Scope, ref: string) {
  const q = ref.trim().toLowerCase(), all = s.d.investigations
  const hit = all.find(i => i.id === ref.trim()) ?? all.find(i => i.title.toLowerCase() === q) ?? (all.filter(i => i.title.toLowerCase().includes(q) || i.assetId.toLowerCase() === q).length === 1 ? all.filter(i => i.title.toLowerCase().includes(q) || i.assetId.toLowerCase() === q)[0] : undefined)
  if (!hit) throw bad(`No single investigation matches "${ref}". Existing: ${all.slice(0, 8).map(i => `"${i.title}" (${i.assetId})`).join('; ') || 'none'}.`)
  return hit
}

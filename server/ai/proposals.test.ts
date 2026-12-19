// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { NOW, twoWorkspaces } from './fixtures'
import { ProposalStore } from './proposals'

const who = (s: { orgId: string; userId: string; userName: string; role: string }) => ({ orgId: s.orgId, userId: s.userId, userName: s.userName, role: s.role })

describe('AI proposals: the assistant proposes, a person confirms', () => {
  it('changes nothing until confirmed, then writes through the normal service functions', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice), store = new ProposalStore(() => NOW)
    const before = { notes: w.A.investigations[0].notes.length, wo: w.A.maintenance.length }
    const n = store.propose(s, 'engineer_note', { investigation: 'Rising vibration on P-204', text: 'Vibration now 5.6 mm/s, nearing the 6.1 limit.' })
    const wo = store.propose(s, 'work_order', { asset: 'P-204', title: 'Inspect bearings', priority: 'Urgent', assignee: 'Alice' })
    expect(w.A.investigations[0].notes.length).toBe(before.notes); expect(w.A.maintenance.length).toBe(before.wo)
    expect(n.details.find(x => x.label === 'Author')?.value).toBe('Alice')
    await store.confirm(w.A, who(s), n.id); await store.confirm(w.A, who(s), wo.id)
    expect(w.A.investigations[0].notes[0]).toMatchObject({ author: 'Alice', text: 'Vibration now 5.6 mm/s, nearing the 6.1 limit.' })
    expect(w.A.maintenance.at(-1)).toMatchObject({ title: 'Inspect bearings', priority: 'Urgent', assignee: 'Alice', status: 'Scheduled' })
  })

  it('is idempotent: confirming twice does not write twice', async () => {
    const w = await twoWorkspaces(), s = w.scopeFor(w.A, w.alice), store = new ProposalStore(() => NOW)
    const p = store.propose(s, 'work_order', { asset: 'M-031', title: 'Check terminal box' }), n = w.A.maintenance.length
    await store.confirm(w.A, who(s), p.id); await store.confirm(w.A, who(s), p.id)
    expect(w.A.maintenance.length).toBe(n + 1)
  })

  it('refuses what the person\'s role cannot do, at proposal time and again at confirmation', async () => {
    const w = await twoWorkspaces(), store = new ProposalStore(() => NOW)
    const viewer = w.scopeFor(w.A, w.viewer)
    expect(() => store.propose(viewer, 'engineer_note', { investigation: 'Rising vibration on P-204', text: 'x' })).toThrow(/cannot do this/)
    expect(() => store.propose(viewer, 'work_order', { asset: 'P-204', title: 'x' })).toThrow(/cannot do this/)
    // Demoted between proposing and confirming: the CURRENT role decides.
    const s = w.scopeFor(w.A, w.alice, 'Reliability Engineer'), p = store.propose(s, 'work_order', { asset: 'P-204', title: 'Inspect' })
    await expect(store.confirm(w.A, { ...who(s), role: 'Technician' }, p.id)).rejects.toThrow(/no longer do this/)
    expect(w.A.maintenance.some(m => m.title === 'Inspect')).toBe(false)
    // A Technician may leave notes but not open work orders.
    const tech = w.scopeFor(w.A, w.alice, 'Technician')
    expect(store.propose(tech, 'engineer_note', { investigation: 'P-204', text: 'looks loose' }).kind).toBe('engineer_note')
    expect(() => store.propose(tech, 'work_order', { asset: 'P-204', title: 'x' })).toThrow(/cannot do this/)
  })

  it('cannot target another workspace, and one person cannot confirm another person\'s proposal', async () => {
    const w = await twoWorkspaces(), store = new ProposalStore(() => NOW), sa = w.scopeFor(w.A, w.alice), sb = w.scopeFor(w.B, w.bob)
    expect(() => store.propose(sa, 'work_order', { asset: 'FAN-9', title: 'x' })).toThrow(/No asset matches/)
    expect(() => store.propose(sa, 'engineer_note', { investigation: 'Borealis confidential kiln issue', text: 'x' })).toThrow(/No single investigation/)
    const p = store.propose(sa, 'work_order', { asset: 'P-204', title: 'Mine' })
    await expect(store.confirm(w.B, who(sb), p.id)).rejects.toThrow(/not found/i)
    await expect(store.confirm(w.A, { ...who(sa), userId: w.bob.id, userName: 'Bob' }, p.id)).rejects.toThrow(/not found/i)
    expect(store.list(w.B.org.id, w.bob.id)).toEqual([])
  })

  it('validates input, reports useful errors, and expires', async () => {
    const w = await twoWorkspaces(); let t = NOW; const store = new ProposalStore(() => t), s = w.scopeFor(w.A, w.alice)
    expect(() => store.propose(s, 'work_order', { asset: 'P-204', title: 'x', priority: 'Whenever' })).toThrow(/priority must be one of/)
    expect(() => store.propose(s, 'work_order', { asset: 'P-204', title: 'x', assignee: 'Mallory' })).toThrow(/not a member/)
    expect(() => store.propose(s, 'work_order', { asset: 'P-204', title: '' })).toThrow(/Title is required/)
    const p = store.propose(s, 'open_investigation', { asset: 'M-031', title: 'Motor check' })
    t += 31 * 60_000
    await expect(store.confirm(w.A, who(s), p.id)).rejects.toThrow(/expired/)
  })

  it('opening an investigation keeps an existing open one rather than duplicating it', async () => {
    const w = await twoWorkspaces(), store = new ProposalStore(() => NOW), s = w.scopeFor(w.A, w.alice)
    const p = store.propose(s, 'open_investigation', { asset: 'P-204', title: 'Another one' }), n = w.A.investigations.length
    expect(p.title).toMatch(/already has an open investigation/)
    const done = await store.confirm(w.A, who(s), p.id)
    expect(w.A.investigations.length).toBe(n); expect(done.result).toMatch(/Kept the existing/)
  })
})

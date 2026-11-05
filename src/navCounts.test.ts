import { describe, expect, it } from 'vitest'
import { demoNavCounts, orgNavCounts } from './app/navCounts'
import { assets as demoAssets } from './data/assets'
import type { Analysis, MaintenanceRecord, OrgAsset, OrgInvestigation } from './types'

const NOW = Date.UTC(2026, 10, 2, 12), H = 3600e3, D = 24 * H
const asset = (id: string, lifecycle: OrgAsset['lifecycle'] = 'Active'): OrgAsset => ({ id, name: id, type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle, signals: [], intervalDays: 7, createdAt: NOW - 30 * D })
const an = (nextReadingDue: number, status: Analysis['status'] = 'Normal'): Analysis => ({ status, riskLevel: 'Low', findings: ['f'], supportingSignals: [], recommendedAction: '', nextReadingDue, dataSufficiency: 'Established baseline', analyzedAt: NOW })
const inv = (id: string, assetId: string, status: OrgInvestigation['status']): OrgInvestigation => ({ id, assetId, title: 't', status, startedAt: NOW, notes: [] })
const mt = (id: string, status: MaintenanceRecord['status']): MaintenanceRecord => ({ id, assetId: 'A', title: 't', status, at: NOW })
const ws = (o: Partial<Parameters<typeof orgNavCounts>[0]> = {}) => ({ assets: [], analyses: {}, investigations: [], maintenance: [], readings: [], org: null, ...o })

describe('sidebar counts (organization workspace)', () => {
  it('shows 0 for everything in an empty workspace', () => {
    const c = orgNavCounts(ws(), NOW)
    expect(Object.values(c).map(x => x!.value)).toEqual([0, 0, 0, 0, 0])
    expect(c['/readings']!.tone).toBe('warning')
  })
  it('counts assets, excluding nothing', () => {
    expect(orgNavCounts(ws({ assets: [asset('A'), asset('B', 'Retired')] }), NOW)['/assets']).toMatchObject({ value: 2, tone: 'brand' })
  })
  it('readings: due today is warning', () => {
    const c = orgNavCounts(ws({ assets: [asset('A'), asset('B')], analyses: { A: an(NOW + H), B: an(NOW + 2 * D) } }), NOW)
    expect(c['/readings']).toMatchObject({ value: 1, tone: 'warning' })
  })
  it('readings: overdue wins over due today and is not added to it', () => {
    const c = orgNavCounts(ws({ assets: [asset('A'), asset('B'), asset('C')], analyses: { A: an(NOW - 2 * D), B: an(NOW + H), C: an(NOW + H) } }), NOW)
    expect(c['/readings']).toMatchObject({ value: 1, tone: 'danger' })
  })
  it('readings: paused assets are not counted', () => {
    const c = orgNavCounts(ws({ assets: [asset('A', 'Under Maintenance')], analyses: { A: an(NOW - 2 * D) } }), NOW)
    expect(c['/readings']).toMatchObject({ value: 0, tone: 'warning' })
  })
  it('investigations exclude Resolved and Closed', () => {
    const investigations = (['Detected', 'Acknowledged', 'Investigating', 'Action required', 'Resolved', 'Closed'] as const).map((s, i) => inv(String(i), 'A', s))
    expect(orgNavCounts(ws({ investigations }), NOW)['/investigations']!.value).toBe(4)
  })
  it('alerts count only Active ones (not Investigating)', () => {
    const base = { assets: [asset('A'), asset('B')], readings: [{ id: 'r', assetId: 'A', at: NOW, values: {} }, { id: 'r2', assetId: 'B', at: NOW, values: {} }], analyses: { A: an(NOW + 3 * D, 'High risk'), B: an(NOW + 3 * D, 'Monitor') } }
    expect(orgNavCounts(ws(base), NOW)['/alerts']).toMatchObject({ value: 2, tone: 'warning' })
    expect(orgNavCounts(ws({ ...base, investigations: [inv('1', 'A', 'Investigating')] }), NOW)['/alerts']!.value).toBe(1)
    expect(orgNavCounts(ws({ ...base, investigations: [inv('1', 'A', 'Resolved')] }), NOW)['/alerts']!.value).toBe(2)
  })
  it('maintenance counts Required, Scheduled and In progress but not Completed', () => {
    const maintenance = (['Required', 'Scheduled', 'In progress', 'Completed'] as const).map((s, i) => mt(String(i), s))
    expect(orgNavCounts(ws({ maintenance }), NOW)['/maintenance']).toMatchObject({ value: 3, tone: 'brand' })
  })
})

describe('sidebar counts (demo workspace)', () => {
  it('has no readings badge and counts the fleet', () => {
    const c = demoNavCounts([])
    expect(c['/readings']).toBeUndefined()
    expect(c['/assets']!.value).toBe(demoAssets.length)
    expect(c['/alerts']!.value).toBe(4)
    expect(c['/maintenance']!.value).toBe(2)
  })
  it('follows investigations: alerts with an investigation leave Active, open work orders add to maintenance', () => {
    const i = { assetId: 'P-204', title: 't', status: 'Investigating' as const, team: '', started: '', notes: [], workOrders: [{ id: 'WO-1', assetId: 'P-204', issue: '', priority: '', team: '', description: '', at: '' }] }
    const c = demoNavCounts([i])
    expect(c['/investigations']!.value).toBe(1)
    expect(c['/alerts']!.value).toBe(3)
    expect(c['/maintenance']!.value).toBe(3)
    expect(demoNavCounts([{ ...i, status: 'Closed' }])['/investigations']!.value).toBe(0)
  })
})

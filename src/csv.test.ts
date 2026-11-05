import { describe, expect, it } from 'vitest'
import { parseReadingsCsv } from './utils/csv'
import { EQUIPMENT } from './data/equipment'
import type { OrgAsset } from './types'
const asset: OrgAsset = { id: 'P-204', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', signals: EQUIPMENT.Pump.signals().slice(0, 2), intervalDays: 3, createdAt: 0 }
describe('readings CSV import', () => {
  it('parses valid rows case-insensitively and ignores blank cells', () => {
    const r = parseReadingsCsv('Asset_ID,Date,vibration,TEMPERATURE\np-204,2026-09-01,5.2,\nP-204,2026-09-02,5.4,61', [asset])
    expect(r.readings).toHaveLength(2); expect(r.readings[0].values).toEqual({ Vibration: 5.2 }); expect(r.readings[1].values).toEqual({ Vibration: 5.4, Temperature: 61 }); expect(r.errors).toEqual([])
  })
  it('reports every bad row with its line number instead of silently dropping it', () => {
    const r = parseReadingsCsv('asset_id,date,Vibration\nX-1,2026-09-01,5\nP-204,nope,5\nP-204,2026-09-01,abc\nP-204,2026-09-01,', [asset])
    expect(r.readings).toHaveLength(0); expect(r.skipped).toBe(4); expect(r.errors[0]).toMatch(/Row 2.*unknown asset/); expect(r.errors[1]).toMatch(/Row 3.*date/); expect(r.errors[2]).toMatch(/Row 4.*not a number/); expect(r.errors[3]).toMatch(/Row 5/)
  })
  it('reports real file line numbers even when blank lines are present', () => {
    expect(parseReadingsCsv('asset_id,date,Vibration\n\nX-1,2026-09-01,5', [asset]).errors[0]).toMatch(/^Row 3:/)
  })
  it('rejects a file without the required columns', () => { expect(parseReadingsCsv('a,b\n1,2', [asset]).errors[0]).toMatch(/asset_id and date/) })
})

import { parseAssetsCsv } from './utils/csv'
describe('asset CSV import', () => {
  it('builds assets with signals and interval from type and criticality', () => {
    const r = parseAssetsCsv('asset_id,name,type,criticality,location\nP-1,Pump 1,pump,critical,Floor A\nF-1,Fan 1,Fan,,Roof', [])
    expect(r.errors).toEqual([]); expect(r.assets).toHaveLength(2)
    expect(r.assets[0]).toMatchObject({ type: 'Pump', criticality: 'Critical', intervalDays: 1, location: 'Floor A' }); expect(r.assets[0].signals.length).toBeGreaterThan(2)
    expect(r.assets[1]).toMatchObject({ criticality: 'Medium', intervalDays: 5 })
  })
  it('skips unknown types, bad criticality and duplicate ids with line numbers', () => {
    const r = parseAssetsCsv('asset_id,name,type,criticality\nP-1,A,Pump,High\np-1,B,Pump,High\nX-1,C,Spaceship,High\nP-2,D,Pump,Extreme', [asset])
    expect(r.assets).toHaveLength(1); expect(r.errors[0]).toMatch(/Row 3.*already exists/); expect(r.errors[1]).toMatch(/Row 4.*equipment type/); expect(r.errors[2]).toMatch(/Row 5.*criticality/)
  })
})

import { splitLine } from './utils/csv'
describe('quoted CSV values', () => {
  it('splits on commas only outside quotes and unescapes doubled quotes', () => {
    expect(splitLine('P-1,"Pump, main","12"" feed",Pump')).toEqual(['P-1', 'Pump, main', '12" feed', 'Pump'])
    expect(splitLine('a, b ,')).toEqual(['a', 'b', ''])
  })
  it('imports an asset whose name contains a comma', () => {
    const r = parseAssetsCsv('asset_id,name,type,location\nP-1,"Cooling pump, unit 1",Pump,"Floor A, Bay 2"', [])
    expect(r.errors).toEqual([]); expect(r.assets[0]).toMatchObject({ name: 'Cooling pump, unit 1', location: 'Floor A, Bay 2' })
  })
})

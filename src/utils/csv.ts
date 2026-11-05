import type { OrgAsset, Reading } from '../types'
/** Splits one CSV line, honoring "quoted, values" and "" escaped quotes. Quoted values may not span lines. */
export function splitLine(line: string): string[] {
  const out: string[] = []; let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { out.push(cur.trim()); cur = '' }
    else cur += ch
  }
  out.push(cur.trim()); return out
}
export interface ImportResult { readings: Omit<Reading, 'id'>[]; errors: string[]; skipped: number }
/** Columns: asset_id, date, then any signal names configured on the asset (case-insensitive). Blank cells are ignored. */
export function parseReadingsCsv(text: string, assets: OrgAsset[]): ImportResult {
  const lines = text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), n: i + 1 })).filter(x => x.l), out: ImportResult = { readings: [], errors: [], skipped: 0 }
  if (!lines.length) { out.errors.push('The file is empty.'); return out }
  const head = splitLine(lines[0].l).map(h => h.toLowerCase()), iId = head.indexOf('asset_id'), iDate = head.indexOf('date')
  if (iId < 0 || iDate < 0) { out.errors.push('The first row must include asset_id and date columns.'); return out }
  lines.slice(1).forEach(({ l, n: row }) => {
    const c = splitLine(l), fail = (m: string) => { out.skipped++; out.errors.push(`Row ${row}: ${m}`) }
    const asset = assets.find(a => a.id.toLowerCase() === c[iId]?.toLowerCase()), at = Date.parse(c[iDate] ?? '')
    if (!asset) return fail(`unknown asset "${c[iId] ?? ''}"`)
    if (Number.isNaN(at)) return fail(`unreadable date "${c[iDate] ?? ''}"`)
    const values: Record<string, number> = {}
    for (const s of asset.signals) { const i = head.indexOf(s.name.toLowerCase()); if (i < 0 || c[i] === undefined || c[i] === '') continue; const v = Number(c[i]); if (Number.isNaN(v)) return fail(`${s.name} "${c[i]}" is not a number`); values[s.name] = v }
    if (!Object.keys(values).length) return fail('no readings for this asset\'s signals')
    out.readings.push({ assetId: asset.id, at, values })
  })
  return out
}

import { EQUIPMENT, EQUIPMENT_TYPES, recommendInterval } from '../data/equipment'
import type { Criticality } from '../types'
export interface AssetImport { assets: Omit<OrgAsset, 'createdAt' | 'lifecycle'>[]; errors: string[]; skipped: number }
/** Columns: asset_id, name, type (required); criticality, manufacturer, model, serial, location, system (optional). Signals and interval come from the equipment type. */
export function parseAssetsCsv(text: string, existing: OrgAsset[]): AssetImport {
  const lines = text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), n: i + 1 })).filter(x => x.l), out: AssetImport = { assets: [], errors: [], skipped: 0 }
  if (!lines.length) { out.errors.push('The file is empty.'); return out }
  const head = splitLine(lines[0].l).map(h => h.toLowerCase()), col = (k: string) => head.indexOf(k)
  if (['asset_id', 'name', 'type'].some(k => col(k) < 0)) { out.errors.push('The first row must include asset_id, name and type columns.'); return out }
  const ids = new Set(existing.map(a => a.id.toLowerCase()))
  lines.slice(1).forEach(({ l, n: row }) => {
    const c = splitLine(l), get = (k: string) => (col(k) >= 0 ? c[col(k)] ?? '' : ''), fail = (m: string) => { out.skipped++; out.errors.push(`Row ${row}: ${m}`) }
    const id = get('asset_id'), type = EQUIPMENT_TYPES.find(t => t.toLowerCase() === get('type').toLowerCase())
    const crit = (['Low', 'Medium', 'High', 'Critical'] as Criticality[]).find(x => x.toLowerCase() === (get('criticality') || 'medium').toLowerCase())
    if (!id || !get('name')) return fail('asset_id and name are required')
    if (!type) return fail(`unknown equipment type "${get('type')}"`)
    if (!crit) return fail(`unknown criticality "${get('criticality')}"`)
    if (ids.has(id.toLowerCase())) return fail(`asset "${id}" already exists`)
    ids.add(id.toLowerCase())
    out.assets.push({ id, name: get('name'), type, manufacturer: get('manufacturer'), model: get('model'), serial: get('serial'), location: get('location'), system: get('system'), criticality: crit, signals: EQUIPMENT[type].signals(), intervalDays: recommendInterval(type, crit).days })
  })
  return out
}

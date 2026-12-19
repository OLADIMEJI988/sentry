import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { EntrySchema, passageOf, type Entry } from './schema'

export const ENTRIES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'entries')

export interface LoadedEntry extends Entry { passage: string; hash: string }

/** Reads and validates every entries/*.json. Throws (naming the file and entry) rather than silently skipping a bad one. */
export function loadEntries(dir = ENTRIES_DIR): LoadedEntry[] {
  const out: LoadedEntry[] = [], seen = new Map<string, string>()
  if (!fs.existsSync(dir)) return out
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as unknown
    if (!Array.isArray(raw)) throw new Error(`${f}: expected a JSON array of entries`)
    raw.forEach((x, i) => {
      const r = EntrySchema.safeParse(x)
      if (!r.success) throw new Error(`${f} entry ${i + 1}${(x as { id?: string })?.id ? ` (${(x as { id: string }).id})` : ''}: ${r.error.issues.map(p => `${p.path.join('.')} ${p.message}`).join('; ')}`)
      if (seen.has(r.data.id)) throw new Error(`${f}: duplicate entry id "${r.data.id}" (also in ${seen.get(r.data.id)})`)
      seen.set(r.data.id, f)
      const passage = passageOf(r.data)
      out.push({ ...r.data, passage, hash: crypto.createHash('sha256').update(passage + JSON.stringify(r.data.sources)).digest('hex').slice(0, 16) })
    })
  }
  return out
}

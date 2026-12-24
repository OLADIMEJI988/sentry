import mysql, { type Pool, type PoolConnection } from 'mysql2/promise'
import type { DB, OrgData, Persistence } from './store'
import crypto from 'node:crypto'
import { planOf } from '../src/data/plans'

export interface MysqlConfig { host: string; port: number; user: string; password: string; database: string }
export type Row = Record<string, unknown>
export interface Def { table: string; key: string[]; cols: string[] }
// Dependency order: parents first. Deletes run in reverse order, upserts in this order.
export const DEFS: Def[] = [
  { table: 'users', key: ['id'], cols: ['id', 'email', 'name', 'password_salt', 'password_hash', 'created_at', 'plan', 'session_version', 'google_sub', 'google_picture'] },
  { table: 'organizations', key: ['id'], cols: ['id', 'name', 'industry', 'location', 'timezone', 'reading_time', 'created_at'] },
  { table: 'memberships', key: ['org_id', 'user_id'], cols: ['org_id', 'user_id', 'role'] },
  { table: 'assets', key: ['org_id', 'id'], cols: ['org_id', 'id', 'name', 'type', 'manufacturer', 'model', 'serial', 'location', 'system_name', 'criticality', 'lifecycle', 'interval_days', 'created_at'] },
  { table: 'asset_signals', key: ['org_id', 'asset_id', 'name'], cols: ['org_id', 'asset_id', 'name', 'unit', 'range_min', 'range_max', 'sort_order'] },
  { table: 'readings', key: ['id'], cols: ['id', 'org_id', 'asset_id', 'taken_at'] },
  { table: 'reading_values', key: ['reading_id', 'signal_name'], cols: ['reading_id', 'signal_name', 'value'] },
  { table: 'analyses', key: ['org_id', 'asset_id'], cols: ['org_id', 'asset_id', 'status', 'risk_level', 'findings', 'supporting_signals', 'recommended_action', 'next_reading_due', 'data_sufficiency', 'analyzed_at'] },
  { table: 'investigations', key: ['id'], cols: ['id', 'org_id', 'asset_id', 'title', 'status', 'started_at'] },
  { table: 'investigation_notes', key: ['id'], cols: ['id', 'investigation_id', 'author', 'created_at', 'note_text'] },
  { table: 'maintenance_records', key: ['id'], cols: ['id', 'org_id', 'asset_id', 'title', 'status', 'created_at', 'priority', 'assignee', 'description', 'investigation_id'] },
]
export const json = (v: unknown): any => (typeof v === 'string' ? JSON.parse(v) : v) // MySQL returns parsed JSON, MariaDB returns text

/** Flattens the in-memory model into table rows. Loading and saving both go through this, so they cannot drift apart. */
export function rowsOf(db: DB): Record<string, Row[]> {
  const t: Record<string, Row[]> = Object.fromEntries(DEFS.map(d => [d.table, [] as Row[]]))
  for (const u of db.users) t.users.push({ id: u.id, email: u.email, name: u.name, password_salt: u.salt, password_hash: u.hash, created_at: u.createdAt ?? 0, plan: u.plan ?? 'free', session_version: u.sessionVersion ?? 0, google_sub: u.googleSub ?? null, google_picture: u.googlePicture ?? null })
  for (const d of Object.values(db.orgs)) {
    const o = d.org
    t.organizations.push({ id: o.id, name: o.name, industry: o.industry, location: o.location, timezone: o.timezone, reading_time: o.readingTime || null, created_at: d.createdAt ?? 0 })
    for (const m of d.members) t.memberships.push({ org_id: o.id, user_id: m.userId, role: m.role })
    for (const a of d.assets) {
      t.assets.push({ org_id: o.id, id: a.id, name: a.name, type: a.type, manufacturer: a.manufacturer, model: a.model, serial: a.serial, location: a.location, system_name: a.system, criticality: a.criticality, lifecycle: a.lifecycle, interval_days: a.intervalDays, created_at: a.createdAt })
      a.signals.forEach((s, i) => t.asset_signals.push({ org_id: o.id, asset_id: a.id, name: s.name, unit: s.unit, range_min: s.lo, range_max: s.hi, sort_order: i }))
    }
    for (const r of d.readings) {
      t.readings.push({ id: r.id, org_id: o.id, asset_id: r.assetId, taken_at: r.at })
      for (const [k, v] of Object.entries(r.values)) t.reading_values.push({ reading_id: r.id, signal_name: k, value: v })
    }
    for (const [assetId, a] of Object.entries(d.analyses)) t.analyses.push({ org_id: o.id, asset_id: assetId, status: a.status, risk_level: a.riskLevel, findings: JSON.stringify(a.findings), supporting_signals: JSON.stringify(a.supportingSignals), recommended_action: a.recommendedAction, next_reading_due: a.nextReadingDue, data_sufficiency: a.dataSufficiency, analyzed_at: a.analyzedAt })
    for (const i of d.investigations) {
      t.investigations.push({ id: i.id, org_id: o.id, asset_id: i.assetId, title: i.title, status: i.status, started_at: i.startedAt })
      for (const n of i.notes) t.investigation_notes.push({ id: n.id, investigation_id: i.id, author: n.author, created_at: n.at, note_text: n.text })
    }
    for (const m of d.maintenance) t.maintenance_records.push({ id: m.id, org_id: o.id, asset_id: m.assetId, title: m.title, status: m.status, created_at: m.at, priority: m.priority ?? null, assignee: m.assignee ?? null, description: m.description ?? null, investigation_id: m.investigationId ?? null })
  }
  return t
}
export type Snapshot = Record<string, Map<string, { row: Row; sig: string }>>
export function snapshotOf(db: DB): Snapshot {
  const rows = rowsOf(db), out: Snapshot = {}
  for (const d of DEFS) out[d.table] = new Map(rows[d.table].map(r => [d.key.map(k => String(r[k])).join('\u0001'), { row: r, sig: JSON.stringify(d.cols.map(c => r[c])) }]))
  return out
}
const friendly = (e: unknown, c: MysqlConfig) => {
  const code = (e as { code?: string }).code, at = `${c.host}:${c.port}`
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT') return new Error(`Cannot connect to MySQL at ${at}. Is MySQL/MariaDB running, and is MYSQL_PORT correct?`)
  if (code === 'ER_ACCESS_DENIED_ERROR') return new Error(`MySQL at ${at} refused the login. Check MYSQL_USER and MYSQL_PASSWORD in .env.`)
  if (code === 'ER_BAD_DB_ERROR') return new Error(`Database "${c.database}" does not exist on ${at}. Create it and import database/sentinel_schema.sql.`)
  return e instanceof Error ? e : new Error(String(e))
}

/** MySQL/MariaDB persistence. Working data is held in memory (single server process); every save() writes only the changed rows in one transaction. */
export class MysqlStore implements Persistence {
  private last: Snapshot = {}
  private queue: Promise<void> = Promise.resolve()
  private constructor(private pool: Pool, public db: DB) {}

  static async connect(c: MysqlConfig, secret?: string): Promise<MysqlStore> {
    const pool = mysql.createPool({ host: c.host, port: c.port, user: c.user, password: c.password, database: c.database, connectionLimit: 5, supportBigNumbers: true, bigNumberStrings: false, charset: 'utf8mb4' })
    try {
      const [t] = await pool.query<any[]>('SELECT table_name AS n FROM information_schema.tables WHERE table_schema = ?', [c.database])
      const have = new Set(t.map(r => String(r.n ?? r.TABLE_NAME).toLowerCase())), missing = DEFS.map(d => d.table).filter(n => !have.has(n))
      if (missing.length) throw new Error(`Database "${c.database}" is missing tables: ${missing.join(', ')}. Import database/sentinel_schema.sql first.`)
      // Databases created before subscription plans existed: add the column in place instead of asking for a re-import.
      const [c1] = await pool.query<any[]>("SELECT 1 AS x FROM information_schema.columns WHERE table_schema = ? AND table_name = 'users' AND column_name = 'plan'", [c.database])
      if (!c1.length) await pool.query("ALTER TABLE `users` ADD COLUMN `plan` VARCHAR(20) NOT NULL DEFAULT 'free'")
      // Same for the session version (password changes sign every other session out).
      const [c2] = await pool.query<any[]>("SELECT 1 AS x FROM information_schema.columns WHERE table_schema = ? AND table_name = 'users' AND column_name = 'session_version'", [c.database])
      if (!c2.length) await pool.query('ALTER TABLE `users` ADD COLUMN `session_version` INT UNSIGNED NOT NULL DEFAULT 0')
      // And for Google sign-in.
      const [c3] = await pool.query<any[]>("SELECT 1 AS x FROM information_schema.columns WHERE table_schema = ? AND table_name = 'users' AND column_name = 'google_sub'", [c.database])
      if (!c3.length) await pool.query('ALTER TABLE `users` ADD COLUMN `google_sub` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD COLUMN `google_picture` VARCHAR(2048) NULL, ADD UNIQUE KEY `uq_users_google_sub` (`google_sub`)')
      const store = new MysqlStore(pool, await MysqlStore.load(pool, secret))
      store.last = snapshotOf(store.db)
      return store
    } catch (e) { await pool.end().catch(() => undefined); throw friendly(e, c) }
  }
  async close() { await this.pool.end() }

  private static async load(pool: Pool, secret = crypto.randomBytes(32).toString('hex')): Promise<DB> {
    const q = async (sql: string) => (await pool.query<any[]>(sql))[0]
    const db: DB = { secret, users: [], orgs: {} }
    for (const u of await q('SELECT * FROM users ORDER BY created_at, id')) db.users.push({ id: u.id, email: u.email, name: u.name, salt: u.password_salt, hash: u.password_hash, createdAt: Number(u.created_at), plan: planOf(u.plan).id, sessionVersion: Number(u.session_version ?? 0), ...(u.google_sub ? { googleSub: u.google_sub } : {}), ...(u.google_picture ? { googlePicture: u.google_picture } : {}) })
    for (const o of await q('SELECT * FROM organizations ORDER BY created_at, id')) db.orgs[o.id] = { org: { id: o.id, name: o.name, industry: o.industry, location: o.location, timezone: o.timezone, ...(o.reading_time ? { readingTime: o.reading_time } : {}) }, createdAt: Number(o.created_at), members: [], assets: [], readings: [], analyses: {}, investigations: [], maintenance: [] }
    for (const m of await q('SELECT * FROM memberships')) db.orgs[m.org_id]?.members.push({ userId: m.user_id, role: m.role })
    const assets = new Map<string, OrgData['assets'][number]>()
    for (const a of await q('SELECT * FROM assets ORDER BY created_at, id')) { const x = { id: a.id, name: a.name, type: a.type, manufacturer: a.manufacturer, model: a.model, serial: a.serial, location: a.location, system: a.system_name, criticality: a.criticality, lifecycle: a.lifecycle, signals: [] as OrgData['assets'][number]['signals'], intervalDays: a.interval_days, createdAt: Number(a.created_at) }; assets.set(`${a.org_id}|${a.id}`, x); db.orgs[a.org_id]?.assets.push(x) }
    for (const s of await q('SELECT * FROM asset_signals ORDER BY sort_order')) assets.get(`${s.org_id}|${s.asset_id}`)?.signals.push({ name: s.name, unit: s.unit, lo: s.range_min, hi: s.range_max })
    const readings = new Map<string, OrgData['readings'][number]>()
    for (const r of await q('SELECT * FROM readings ORDER BY taken_at, id')) { const x = { id: r.id, assetId: r.asset_id, at: Number(r.taken_at), values: {} as Record<string, number> }; readings.set(r.id, x); db.orgs[r.org_id]?.readings.push(x) }
    for (const v of await q('SELECT * FROM reading_values')) if (readings.has(v.reading_id)) readings.get(v.reading_id)!.values[v.signal_name] = v.value
    for (const a of await q('SELECT * FROM analyses')) db.orgs[a.org_id].analyses[a.asset_id] = { status: a.status, riskLevel: a.risk_level, findings: json(a.findings), supportingSignals: json(a.supporting_signals), recommendedAction: a.recommended_action, nextReadingDue: Number(a.next_reading_due), dataSufficiency: a.data_sufficiency, analyzedAt: Number(a.analyzed_at) }
    const invs = new Map<string, OrgData['investigations'][number]>()
    for (const i of await q('SELECT * FROM investigations ORDER BY started_at, id')) { const x = { id: i.id, assetId: i.asset_id, title: i.title, status: i.status, startedAt: Number(i.started_at), notes: [] as OrgData['investigations'][number]['notes'] }; invs.set(i.id, x); db.orgs[i.org_id]?.investigations.push(x) }
    for (const n of await q('SELECT * FROM investigation_notes ORDER BY created_at DESC, id')) invs.get(n.investigation_id)?.notes.push({ id: n.id, author: n.author, at: Number(n.created_at), text: n.note_text }) // newest first, as the API presents them
    for (const m of await q('SELECT * FROM maintenance_records ORDER BY created_at, id')) db.orgs[m.org_id]?.maintenance.push({ id: m.id, assetId: m.asset_id, title: m.title, status: m.status, at: Number(m.created_at), ...(m.priority ? { priority: m.priority } : {}), ...(m.assignee ? { assignee: m.assignee } : {}), ...(m.description ? { description: m.description } : {}), ...(m.investigation_id ? { investigationId: m.investigation_id } : {}) })
    return db
  }

  /** Serialized: overlapping saves run one after another. Resolves once the data is committed to MySQL; rejects (and rolls back) if not. */
  save(): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(() => this.flush())
    return this.queue
  }
  private async flush() {
    const next = snapshotOf(this.db)
    const conn: PoolConnection = await this.pool.getConnection()
    try {
      await conn.beginTransaction()
      for (const d of [...DEFS].reverse()) for (const [k, { row }] of this.last[d.table] ?? []) if (!next[d.table].has(k)) await conn.query(`DELETE FROM \`${d.table}\` WHERE ${d.key.map(c => `\`${c}\` = ?`).join(' AND ')}`, d.key.map(c => row[c]))
      for (const d of DEFS) {
        const changed = [...next[d.table]].filter(([k, v]) => this.last[d.table]?.get(k)?.sig !== v.sig).map(([, v]) => d.cols.map(c => v.row[c]))
        const upd = d.cols.filter(c => !d.key.includes(c)).map(c => `\`${c}\` = VALUES(\`${c}\`)`).join(', ')
        for (let i = 0; i < changed.length; i += 500) await conn.query(`INSERT INTO \`${d.table}\` (${d.cols.map(c => `\`${c}\``).join(', ')}) VALUES ? ON DUPLICATE KEY UPDATE ${upd}`, [changed.slice(i, i + 500)])
      }
      await conn.commit(); this.last = next
    } catch (e) { await conn.rollback().catch(() => undefined); throw e } finally { conn.release() }
  }
}

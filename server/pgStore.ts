import crypto from 'node:crypto'
import pg from 'pg'
import { planOf } from '../src/data/plans'
// The table list and the model <-> row mapping are shared with the MySQL store, so both databases always store exactly the same thing.
import { DEFS, json, snapshotOf, type Def, type Snapshot } from './mysqlStore'
import type { DB, OrgData, Persistence } from './store'

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])
/**
 * Turns a DATABASE_URL (as copied from Neon) into pool settings.
 * - SSL is decided here, not by `sslmode=` in the URL: any non-local host gets a verified TLS connection (Neon uses a public CA).
 *   `sslmode=disable`, or a local host without an sslmode, connects without TLS (local development).
 * - `sslmode` and `channel_binding` are removed from the URL: the driver would otherwise print a deprecation warning for `sslmode=require`.
 */
export function poolConfig(url: string): pg.PoolConfig {
  let u: URL
  try { u = new URL(url) } catch { throw new Error('DATABASE_URL is not a valid connection string. It should look like postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require') }
  if (u.protocol !== 'postgresql:' && u.protocol !== 'postgres:') throw new Error('DATABASE_URL must start with postgresql://')
  const mode = (u.searchParams.get('sslmode') ?? '').toLowerCase()
  u.searchParams.delete('sslmode'); u.searchParams.delete('channel_binding')
  const plain = mode === 'disable' || (LOCAL.has(u.hostname) && mode !== 'require' && mode !== 'verify-full' && mode !== 'verify-ca')
  return {
    connectionString: u.toString(),
    ssl: plain ? false : { rejectUnauthorized: mode !== 'no-verify' },
    max: 5, // small on purpose: Neon's pooled endpoint multiplexes these, and the API keeps its data in memory
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 20_000, // a suspended Neon compute needs a few seconds to wake
    keepAlive: true,
    application_name: 'sentry-api',
  }
}
/** Where we are connecting, for log lines and error messages: never includes the user or password. */
export function describeUrl(url: string) { try { const u = new URL(url); return `${u.hostname}${u.port ? ':' + u.port : ''}${u.pathname}` } catch { return 'the configured database' } }

const friendly = (e: unknown, url: string) => {
  const code = (e as { code?: string }).code, at = describeUrl(url)
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new Error(`Cannot connect to PostgreSQL at ${at} (${code}). Check the host in DATABASE_URL, and that the database is running.`)
  if (code === '28P01' || code === '28000') return new Error(`PostgreSQL at ${at} refused the login. Check the user and password in DATABASE_URL (in Neon: Connect, copy the string again, or reset the password).`)
  if (code === '3D000') return new Error(`The database in DATABASE_URL does not exist on ${at}.`)
  if (e instanceof Error && /timeout expired|Connection terminated unexpectedly/i.test(e.message)) return new Error(`Timed out connecting to PostgreSQL at ${at}. A suspended Neon database can take several seconds to wake: try again.`)
  return e instanceof Error ? e : new Error(String(e))
}
/** Errors that a retry can cure: a connection that dropped (Neon suspends idle computes, restarts, and poolers recycle connections). */
const TRANSIENT = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNREFUSED', '57P01', '57P02', '57P03', '08000', '08001', '08003', '08004', '08006', '53300'])
export const isTransient = (e: unknown) => TRANSIENT.has((e as { code?: string }).code ?? '') || (e instanceof Error && /Connection terminated|terminating connection|timeout exceeded when trying to connect|ECONNRESET|socket hang up/i.test(e.message))
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

const ident = (s: string) => `"${s.replace(/"/g, '""')}"`
/** One multi-row upsert. PostgreSQL's replacement for MySQL's `INSERT ... VALUES ? ON DUPLICATE KEY UPDATE`. */
export function upsertSql(d: Def, rows: number) {
  const n = d.cols.length, upd = d.cols.filter(c => !d.key.includes(c))
  const values = Array.from({ length: rows }, (_, r) => `(${d.cols.map((_, c) => `$${r * n + c + 1}`).join(', ')})`).join(', ')
  return `INSERT INTO ${ident(d.table)} (${d.cols.map(ident).join(', ')}) VALUES ${values} ON CONFLICT (${d.key.map(ident).join(', ')}) ${upd.length ? `DO UPDATE SET ${upd.map(c => `${ident(c)} = EXCLUDED.${ident(c)}`).join(', ')}` : 'DO NOTHING'}`
}

/** PostgreSQL persistence (Neon). Same design as MysqlStore: working data is held in memory (one server process) and every save() writes only the changed rows, in one transaction. */
export class PgStore implements Persistence {
  private last: Snapshot = {}
  private queue: Promise<void> = Promise.resolve()
  private constructor(private pool: pg.Pool, public db: DB) {}

  static async connect(url: string, secret?: string): Promise<PgStore> {
    const pool = new pg.Pool(poolConfig(url))
    // An idle connection that the server drops (Neon suspend, restart) is reported here. Without a listener Node would crash the whole API; the pool just discards it and opens a new one when needed.
    pool.on('error', e => console.warn(`[postgres] an idle connection was closed (${e.message}); a new one will be opened when needed`))
    try {
      const { rows: t } = await pool.query("SELECT table_name AS n FROM information_schema.tables WHERE table_schema = current_schema()")
      const have = new Set(t.map(r => String(r.n).toLowerCase())), missing = DEFS.map(d => d.table).filter(n => !have.has(n))
      if (missing.length) throw new Error(`The database is missing tables: ${missing.join(', ')}. Run "npm run db:migrate" (or run database/sentinel_schema_postgres.sql in the Neon SQL Editor) first.`)
      const { rows: c } = await pool.query("SELECT column_name AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'google_sub'")
      if (!c.length) throw new Error('The database is missing the Google sign-in columns. Run "npm run db:migrate" (or run database/sentinel_schema_postgres.sql in the Neon SQL Editor) first.')
      const store = new PgStore(pool, await PgStore.load(pool, secret))
      store.last = snapshotOf(store.db)
      return store
    } catch (e) { await pool.end().catch(() => undefined); throw friendly(e, url) }
  }
  async ping() { await this.pool.query('SELECT 1') }
  async close() { await this.pool.end() }

  private static async load(pool: pg.Pool, secret = crypto.randomBytes(32).toString('hex')): Promise<DB> {
    const q = async (sql: string) => (await pool.query(sql)).rows as any[]
    const db: DB = { secret, users: [], orgs: {} }
    for (const u of await q('SELECT * FROM users ORDER BY created_at, id')) db.users.push({ id: u.id, email: u.email, name: u.name, salt: u.password_salt, hash: u.password_hash, createdAt: Number(u.created_at), plan: planOf(u.plan).id, sessionVersion: Number(u.session_version ?? 0), ...(u.google_sub ? { googleSub: u.google_sub } : {}), ...(u.google_picture ? { googlePicture: u.google_picture } : {}) })
    for (const o of await q('SELECT * FROM organizations ORDER BY created_at, id')) db.orgs[o.id] = { org: { id: o.id, name: o.name, industry: o.industry, location: o.location, timezone: o.timezone, ...(o.reading_time ? { readingTime: o.reading_time } : {}) }, createdAt: Number(o.created_at), members: [], assets: [], readings: [], analyses: {}, investigations: [], maintenance: [] }
    for (const m of await q('SELECT * FROM memberships ORDER BY org_id, user_id')) db.orgs[m.org_id]?.members.push({ userId: m.user_id, role: m.role })
    const assets = new Map<string, OrgData['assets'][number]>()
    for (const a of await q('SELECT * FROM assets ORDER BY created_at, id')) { const x = { id: a.id, name: a.name, type: a.type, manufacturer: a.manufacturer, model: a.model, serial: a.serial, location: a.location, system: a.system_name, criticality: a.criticality, lifecycle: a.lifecycle, signals: [] as OrgData['assets'][number]['signals'], intervalDays: a.interval_days, createdAt: Number(a.created_at) }; assets.set(`${a.org_id}|${a.id}`, x); db.orgs[a.org_id]?.assets.push(x) }
    for (const s of await q('SELECT * FROM asset_signals ORDER BY sort_order, org_id, asset_id, name')) assets.get(`${s.org_id}|${s.asset_id}`)?.signals.push({ name: s.name, unit: s.unit, lo: s.range_min, hi: s.range_max })
    const readings = new Map<string, OrgData['readings'][number]>()
    for (const r of await q('SELECT * FROM readings ORDER BY taken_at, id')) { const x = { id: r.id, assetId: r.asset_id, at: Number(r.taken_at), values: {} as Record<string, number> }; readings.set(r.id, x); db.orgs[r.org_id]?.readings.push(x) }
    for (const v of await q('SELECT * FROM reading_values ORDER BY reading_id, signal_name')) if (readings.has(v.reading_id)) readings.get(v.reading_id)!.values[v.signal_name] = v.value
    for (const a of await q('SELECT * FROM analyses ORDER BY org_id, asset_id')) db.orgs[a.org_id].analyses[a.asset_id] = { status: a.status, riskLevel: a.risk_level, findings: json(a.findings), supportingSignals: json(a.supporting_signals), recommendedAction: a.recommended_action, nextReadingDue: Number(a.next_reading_due), dataSufficiency: a.data_sufficiency, analyzedAt: Number(a.analyzed_at) }
    const invs = new Map<string, OrgData['investigations'][number]>()
    for (const i of await q('SELECT * FROM investigations ORDER BY started_at, id')) { const x = { id: i.id, assetId: i.asset_id, title: i.title, status: i.status, startedAt: Number(i.started_at), notes: [] as OrgData['investigations'][number]['notes'] }; invs.set(i.id, x); db.orgs[i.org_id]?.investigations.push(x) }
    for (const n of await q('SELECT * FROM investigation_notes ORDER BY created_at DESC, id')) invs.get(n.investigation_id)?.notes.push({ id: n.id, author: n.author, at: Number(n.created_at), text: n.note_text }) // newest first, as the API presents them
    for (const m of await q('SELECT * FROM maintenance_records ORDER BY created_at, id')) db.orgs[m.org_id]?.maintenance.push({ id: m.id, assetId: m.asset_id, title: m.title, status: m.status, at: Number(m.created_at), ...(m.priority ? { priority: m.priority } : {}), ...(m.assignee ? { assignee: m.assignee } : {}), ...(m.description ? { description: m.description } : {}), ...(m.investigation_id ? { investigationId: m.investigation_id } : {}) })
    return db
  }

  /** Serialized: overlapping saves run one after another. Resolves once the data is committed to PostgreSQL; rejects (and rolls back) if not. */
  save(): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(() => this.flush())
    return this.queue
  }
  private async flush() {
    const next = snapshotOf(this.db)
    for (let attempt = 1; ; attempt++) {
      try { await this.write(next); this.last = next; return }
      catch (e) {
        // A dropped connection is retried. This is safe: deletes of missing rows do nothing and the upserts are idempotent, even if the first try did commit.
        if (attempt >= 3 || !isTransient(e)) throw e
        console.warn(`[postgres] save failed (${(e as Error).message}); retrying (${attempt}/2)`)
        await sleep(400 * attempt)
      }
    }
  }
  private async write(next: Snapshot) {
    const client = await this.pool.connect()
    let broken: Error | undefined
    try {
      await client.query('BEGIN')
      for (const d of [...DEFS].reverse()) for (const [k, { row }] of this.last[d.table] ?? []) if (!next[d.table].has(k)) await client.query(`DELETE FROM ${ident(d.table)} WHERE ${d.key.map((c, i) => `${ident(c)} = $${i + 1}`).join(' AND ')}`, d.key.map(c => row[c]))
      for (const d of DEFS) {
        const changed = [...next[d.table]].filter(([k, v]) => this.last[d.table]?.get(k)?.sig !== v.sig).map(([, v]) => d.cols.map(c => v.row[c]))
        const per = Math.min(500, Math.floor(60_000 / d.cols.length)) // PostgreSQL allows 65,535 parameters per statement
        for (let i = 0; i < changed.length; i += per) { const chunk = changed.slice(i, i + per); await client.query(upsertSql(d, chunk.length), chunk.flat()) }
      }
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK').catch(() => { broken = e as Error }) // if even ROLLBACK fails the connection is dead: have the pool throw it away
      throw e
    } finally { client.release(broken) }
  }
}

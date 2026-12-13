// @vitest-environment node
import type { AddressInfo } from 'node:net'
import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { describeUrl, isTransient, PgStore, poolConfig, upsertSql } from './pgStore'
import { DEFS } from './mysqlStore'
import { emptyPg, PG_URL } from './testStore'

describe('PostgreSQL connection settings (no database needed)', () => {
  it('verifies TLS for a hosted database and strips sslmode / channel_binding from the URL', () => {
    const c = poolConfig('postgresql://neondb_owner:p%40ss@ep-cool-1-pooler.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require')
    expect(c.ssl).toEqual({ rejectUnauthorized: true })
    expect(c.connectionString).not.toMatch(/sslmode|channel_binding/)
    expect(c.connectionString).toContain('neondb_owner:p%40ss@ep-cool-1-pooler')
  })
  it('uses plain TCP for local databases and for sslmode=disable', () => {
    expect(poolConfig('postgresql://u:p@localhost:5432/sentry').ssl).toBe(false)
    expect(poolConfig('postgres://u:p@127.0.0.1/sentry').ssl).toBe(false)
    expect(poolConfig('postgresql://u:p@db.example.com/sentry?sslmode=disable').ssl).toBe(false)
    expect(poolConfig('postgresql://u:p@localhost/sentry?sslmode=require').ssl).toEqual({ rejectUnauthorized: true })
  })
  it('rejects things that are not PostgreSQL URLs, without echoing them', () => {
    expect(() => poolConfig('not a url')).toThrow(/not a valid connection string/)
    expect(() => poolConfig('mysql://u:secretpw@h/db')).toThrow(/postgresql:\/\//)
    try { poolConfig('mysql://u:secretpw@h/db') } catch (e) { expect(String(e)).not.toContain('secretpw') }
  })
  it('never puts the password in a description of the connection', () => {
    expect(describeUrl('postgresql://neondb_owner:hunter2@ep-x.neon.tech/neondb?sslmode=require')).toBe('ep-x.neon.tech/neondb')
  })
  it('builds a multi-row upsert for every table, and keys every conflict target', () => {
    for (const d of DEFS) { const sql = upsertSql(d, 2); expect(sql).toContain(`ON CONFLICT (${d.key.map(k => `"${k}"`).join(', ')})`); expect(sql).toContain(`$${d.cols.length * 2}`); expect(sql).not.toContain('`') }
    expect(upsertSql(DEFS[0], 1)).toContain('DO UPDATE SET "email" = EXCLUDED."email"')
  })
  it('recognises dropped connections as retryable, and real errors as not', () => {
    expect(isTransient(new Error('Connection terminated unexpectedly'))).toBe(true)
    expect(isTransient(Object.assign(new Error('x'), { code: '57P01' }))).toBe(true)
    expect(isTransient(Object.assign(new Error('duplicate key'), { code: '23505' }))).toBe(false)
  })
})

describe.skipIf(!process.env.PG_TEST)('PostgreSQL persistence', () => {
  const closers: (() => unknown)[] = []
  afterAll(async () => { for (const c of closers) await c() })
  async function boot() {
    await emptyPg()
    const store = await PgStore.connect(PG_URL), srv = createApp(store).listen(0); await new Promise(r => srv.once('listening', r))
    closers.push(() => srv.close(), () => store.close())
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
    const call = async (method: string, path: string, token?: string, body?: unknown) => { const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: (await r.json()) as Record<string, any> } }
    return { store, call }
  }
  const sql = async <T = any>(text: string, params: unknown[] = []) => { const c = new pg.Client({ ...poolConfig(PG_URL), application_name: 'sentry-test-helper' }); await c.connect(); try { return (await c.query(text, params)).rows as T[] } finally { await c.end() } }
  const count = async (table: string) => Number((await sql(`SELECT COUNT(*) AS n FROM "${table}"`))[0].n)

  it('stores every kind of record and reloads an identical copy from the database', async () => {
    const { store, call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Ana Reyes', email: 'ana@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'Acme', industry: 'Manufacturing', location: 'Plant 1', timezone: 'America/New_York', readingTime: '09:00' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'P-204', name: 'Cooling Pump 01', type: 'Pump', criticality: 'High', manufacturer: 'Grundfos', model: 'CR 64-2', location: 'Floor A, Bay 2', system: 'Primary Cooling' })
    for (const [i, v] of [5.1, 5.4, 7.8].entries()) await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', at: 1_700_000_000_000 + i * 864e5, values: { Vibration: v, Temperature: 61.5 } })
    const inv = (await call('POST', `/api/orgs/${org}/investigations`, t, { assetId: 'P-204', title: 'Vibration trend' })).body.investigation.id
    await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, t, { text: 'Checking bearing, "main" side; it\'s \\ odd -- ok.' })
    await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, t, { text: 'Second note ✓ unicode ñ 漢字' })
    await call('PATCH', `/api/orgs/${org}/investigations/${inv}`, t, { status: 'Investigating' })
    await call('POST', `/api/orgs/${org}/maintenance`, t, { assetId: 'P-204', title: 'Bearing inspection', priority: 'High', assignee: 'Ana Reyes', description: 'Check drive-end bearing.', investigationId: inv })
    const reloaded = await PgStore.connect(PG_URL); closers.push(() => reloaded.close())
    expect(reloaded.db.users).toEqual(store.db.users.map(u => ({ plan: 'free', sessionVersion: 0, ...u }))) // the database fills in the column defaults that a brand-new in-memory user does not carry yet
    expect(reloaded.db.orgs).toEqual(store.db.orgs)
    expect(await count('readings')).toBe(3); expect(await count('reading_values')).toBe(6); expect(await count('investigation_notes')).toBe(2)
    expect(Object.keys(reloaded.db.orgs[org].analyses)).toEqual(['P-204']) // analysis (JSONB) survives the round trip
    expect(typeof reloaded.db.orgs[org].readings[0].at).toBe('number') // BIGINT comes back as a number, not a string
  })

  it('persists updates and deletions, and removes a deleted organization completely', async () => {
    const { store, call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Bo', email: 'bo@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'BlueRock', industry: 'Energy', location: 'Site', timezone: 'UTC' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'M-1', name: 'Motor', type: 'Motor' })
    await call('PATCH', `/api/orgs/${org}`, t, { name: 'BlueRock Energy', readingTime: '07:30' })
    await call('PATCH', `/api/orgs/${org}/assets/M-1`, t, { signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 9 }], lifecycle: 'Under Maintenance' })
    let again = await PgStore.connect(PG_URL); expect(again.db.orgs[org].org).toMatchObject({ name: 'BlueRock Energy', readingTime: '07:30' })
    expect(again.db.orgs[org].assets[0]).toMatchObject({ lifecycle: 'Under Maintenance', signals: [{ name: 'Vibration', hi: 9 }] }); expect(again.db.orgs[org].assets[0].signals).toHaveLength(1); await again.close()
    expect((await call('DELETE', `/api/orgs/${org}`, t)).status).toBe(200)
    again = await PgStore.connect(PG_URL); expect(again.db.orgs[org]).toBeUndefined(); await again.close()
    for (const table of ['organizations', 'memberships', 'assets', 'asset_signals']) expect(await count(table)).toBe(0)
    expect(await count('users')).toBe(1); expect(store.db.orgs[org]).toBeUndefined()
  })

  it('keeps every write when many requests arrive at once', async () => {
    const { call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Cy', email: 'cy@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'Parallel Co', industry: 'Energy', location: 'X', timezone: 'UTC' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'P-1', name: 'Pump', type: 'Pump' })
    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-1', at: 1_700_000_000_000 + i * 1000, values: { Vibration: 5 + i / 100 } })))
    expect(results.every(r => r.status === 200)).toBe(true)
    expect(await count('readings')).toBe(25)
    const again = await PgStore.connect(PG_URL); closers.push(() => again.close()); expect(again.db.orgs[org].readings).toHaveLength(25)
  })

  it('saves a large import in one go (more rows than one statement carries)', async () => {
    const { call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Di', email: 'di@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'Bulk Co', industry: 'Energy', location: 'X', timezone: 'UTC' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'P-1', name: 'Pump', type: 'Pump' })
    const readings = Array.from({ length: 1200 }, (_, i) => ({ assetId: 'P-1', at: 1_700_000_000_000 + i * 60_000, values: { Vibration: 5 + (i % 7) / 10, Temperature: 60 } }))
    const r = await call('POST', `/api/orgs/${org}/readings/import`, t, { readings }); expect(r.status).toBe(200)
    expect(await count('readings')).toBe(1200); expect(await count('reading_values')).toBe(2400)
  })

  it('survives the database dropping every connection (as Neon does when it suspends)', async () => {
    const { call, store } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Ed', email: 'ed@acme.test', password: 'correct-horse' })).body.token
    await store.ping()
    const kill = async () => sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'sentry-api'")
    expect((await kill()).length).toBeGreaterThan(0)
    await new Promise(r => setTimeout(r, 200))
    const org = await call('POST', '/api/orgs', t, { name: 'After Drop', industry: 'Energy', location: 'X', timezone: 'UTC' })
    expect(org.status).toBe(200) // the save reconnected by itself
    expect(await sql("SELECT name FROM organizations WHERE id = $1", [org.body.orgId])).toEqual([{ name: 'After Drop' }])
    await kill(); await new Promise(r => setTimeout(r, 200))
    await expect(store.ping()).resolves.toBeUndefined()
  })

  it('enforces the same rules in the database itself as the MySQL schema did', async () => {
    await boot()
    const run = (text: string, p: unknown[] = []) => sql(text, p)
    await run("INSERT INTO users (id,email,name,password_salt,password_hash,created_at) VALUES ('u1','Dup@x.com','D','s','h',1)")
    await expect(run("INSERT INTO users (id,email,name,password_salt,password_hash,created_at) VALUES ('u2','dup@X.com','D','s','h',1)")).rejects.toThrow(/uq_users_email/) // case-insensitive email, like utf8mb4_unicode_ci
    await run("INSERT INTO organizations (id,name,industry,timezone,created_at) VALUES ('o1','O','Energy','UTC',1)")
    await expect(run("INSERT INTO memberships (org_id,user_id,role) VALUES ('o1','u1','Emperor')")).rejects.toThrow(/chk_mem_role/) // ENUM replaced by CHECK
    await expect(run("INSERT INTO users (id,email,name,password_salt,password_hash,created_at) VALUES ('u3','n@x.com','N','s','h',-1)")).rejects.toThrow(/chk_users_created/) // UNSIGNED replaced by CHECK
    await expect(run("INSERT INTO assets (org_id,id,name,type,created_at) VALUES ('nope','a','A','Pump',1)")).rejects.toThrow(/fk_asset_org/)
    await run("INSERT INTO assets (org_id,id,name,type,created_at) VALUES ('o1','a','A','Pump',1)")
    await expect(run("INSERT INTO asset_signals (org_id,asset_id,name,range_min,range_max) VALUES ('o1','a','V',5,5)")).rejects.toThrow(/chk_sig_range/)
    await run("INSERT INTO readings (id,org_id,asset_id,taken_at) VALUES ('r1','o1','a',100)")
    await expect(run("INSERT INTO readings (id,org_id,asset_id,taken_at) VALUES ('r2','o1','a',100)")).rejects.toThrow(/uq_reading_once/)
    await run("INSERT INTO investigations (id,org_id,asset_id,title,started_at) VALUES ('i1','o1','a','T',1)")
    await run("INSERT INTO maintenance_records (id,org_id,asset_id,title,created_at,investigation_id) VALUES ('m1','o1','a','M',1,'i1')")
    await run("DELETE FROM investigations WHERE id = 'i1'") // deleting an investigation keeps its work orders ...
    expect(await run("SELECT investigation_id FROM maintenance_records WHERE id = 'm1'")).toEqual([{ investigation_id: null }]) // ... and clears the link
    await run("DELETE FROM organizations WHERE id = 'o1'") // cascades through everything
    for (const t of ['memberships', 'assets', 'readings', 'maintenance_records']) expect(await count(t)).toBe(0)
  })

  it('refuses to start with a helpful message when the login or database is wrong', async () => {
    const withPw = new URL(PG_URL); withPw.password = 'definitely-wrong'
    const noDb = new URL(PG_URL); noDb.pathname = '/no_such_db'
    const badPort = new URL(PG_URL); badPort.port = '1'
    await expect(PgStore.connect(withPw.toString())).rejects.toThrow(/refused the login/)
    await expect(PgStore.connect(noDb.toString())).rejects.toThrow(/does not exist|refused the login/)
    await expect(PgStore.connect(badPort.toString())).rejects.toThrow(/Cannot connect to PostgreSQL/)
    try { await PgStore.connect(withPw.toString()) } catch (e) { expect(String(e)).not.toContain('definitely-wrong'); expect(String(e)).not.toMatch(/postgres(ql)?:\/\/|@/) } // the message names host and database only
  })

  it('tells you to run the migration when the tables are missing', async () => {
    const c = new pg.Client(poolConfig(PG_URL)); await c.connect()
    await c.query('CREATE SCHEMA IF NOT EXISTS empty_probe')
    await c.end()
    const u = new URL(PG_URL); u.searchParams.set('options', '-c search_path=empty_probe')
    await expect(PgStore.connect(u.toString())).rejects.toThrow(/missing tables: users.*db:migrate/)
    await sql('DROP SCHEMA empty_probe')
  })
})

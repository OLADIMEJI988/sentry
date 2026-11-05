// @vitest-environment node
import type { AddressInfo } from 'node:net'
import mysql from 'mysql2/promise'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { MysqlStore } from './mysqlStore'
import { freshStore, MY } from './testStore'
// These need a real MySQL/MariaDB test database. Run: MYSQL_TEST=1 MYSQL_PORT=3307 npm test
describe.skipIf(!process.env.MYSQL_TEST)('MySQL persistence', () => {
  let close = () => {}
  afterAll(() => close())
  async function boot() {
    const store = (await freshStore()) as MysqlStore, srv = createApp(store).listen(0); await new Promise(r => srv.once('listening', r)); close = () => { srv.close() }
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
    const call = async (method: string, path: string, token?: string, body?: unknown) => { const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: (await r.json()) as Record<string, any> } }
    return { store, call }
  }
  const count = async (table: string) => { const c = await mysql.createConnection(MY); const [r] = await c.query<any[]>(`SELECT COUNT(*) n FROM \`${table}\``); await c.end(); return Number(r[0].n) }

  it('stores every kind of record and reloads an identical copy from the database', async () => {
    const { store, call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Ana Reyes', email: 'ana@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'Acme', industry: 'Manufacturing', location: 'Plant 1', timezone: 'America/New_York', readingTime: '09:00' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'P-204', name: 'Cooling Pump 01', type: 'Pump', criticality: 'High', manufacturer: 'Grundfos', model: 'CR 64-2', location: 'Floor A, Bay 2', system: 'Primary Cooling' })
    for (const [i, v] of [5.1, 5.4, 7.8].entries()) await call('POST', `/api/orgs/${org}/readings`, t, { assetId: 'P-204', at: 1_700_000_000_000 + i * 864e5, values: { Vibration: v, Temperature: 61.5 } })
    const inv = (await call('POST', `/api/orgs/${org}/investigations`, t, { assetId: 'P-204', title: 'Vibration trend' })).body.investigation.id
    await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, t, { text: 'Checking bearing, "main" side.' })
    await call('POST', `/api/orgs/${org}/investigations/${inv}/notes`, t, { text: 'Second note ✓ unicode' })
    await call('PATCH', `/api/orgs/${org}/investigations/${inv}`, t, { status: 'Investigating' })
    await call('POST', `/api/orgs/${org}/maintenance`, t, { assetId: 'P-204', title: 'Bearing inspection', priority: 'High', assignee: 'Ana Reyes', description: 'Check drive-end bearing.', investigationId: inv })
    const reloaded = await MysqlStore.connect(MY)
    expect(reloaded.db.users).toEqual(store.db.users)
    expect(reloaded.db.orgs).toEqual(store.db.orgs)
    expect(await count('readings')).toBe(3); expect(await count('reading_values')).toBe(6); expect(await count('investigation_notes')).toBe(2)
    await reloaded.close()
  })

  it('persists updates and deletions, and removes a deleted organization completely', async () => {
    const { store, call } = await boot()
    const t = (await call('POST', '/api/auth/register', undefined, { name: 'Bo', email: 'bo@acme.test', password: 'correct-horse' })).body.token
    const org = (await call('POST', '/api/orgs', t, { name: 'BlueRock', industry: 'Energy', location: 'Site', timezone: 'UTC' })).body.orgId
    await call('POST', `/api/orgs/${org}/assets`, t, { id: 'M-1', name: 'Motor', type: 'Motor' })
    await call('PATCH', `/api/orgs/${org}`, t, { name: 'BlueRock Energy', readingTime: '07:30' })
    await call('PATCH', `/api/orgs/${org}/assets/M-1`, t, { signals: [{ name: 'Vibration', unit: 'mm/s', lo: 0, hi: 9 }], lifecycle: 'Under Maintenance' })
    let again = await MysqlStore.connect(MY); expect(again.db.orgs[org].org).toMatchObject({ name: 'BlueRock Energy', readingTime: '07:30' })
    expect(again.db.orgs[org].assets[0]).toMatchObject({ lifecycle: 'Under Maintenance', signals: [{ name: 'Vibration', hi: 9 }] }); expect(again.db.orgs[org].assets[0].signals).toHaveLength(1); await again.close()
    expect((await call('DELETE', `/api/orgs/${org}`, t)).status).toBe(200)
    again = await MysqlStore.connect(MY); expect(again.db.orgs[org]).toBeUndefined(); await again.close()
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
    const again = await MysqlStore.connect(MY); expect(again.db.orgs[org].readings).toHaveLength(25); await again.close()
  })

  it('refuses to start with a helpful message when the login or database is wrong', async () => {
    await expect(MysqlStore.connect({ ...MY, password: 'definitely-wrong' })).rejects.toThrow(/refused the login|Cannot connect/)
    await expect(MysqlStore.connect({ ...MY, database: 'no_such_db' })).rejects.toThrow(/does not exist|refused the login/)
    await expect(MysqlStore.connect({ ...MY, port: 1 })).rejects.toThrow(/Cannot connect to MySQL/)
  })
})

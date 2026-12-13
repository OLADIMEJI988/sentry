import mysql from 'mysql2/promise'
import pg from 'pg'
import { MysqlStore, type MysqlConfig } from './mysqlStore'
import { PgStore, poolConfig } from './pgStore'
import { Store, type Persistence } from './store'
export const MY: MysqlConfig = { host: '127.0.0.1', port: Number(process.env.MYSQL_PORT ?? 3307), user: process.env.MYSQL_USER ?? 'root', password: process.env.MYSQL_PASSWORD ?? '', database: process.env.MYSQL_TEST_DB ?? 'sentinel_test' }
/** PostgreSQL test database: PG_TEST=1 TEST_DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/sentinel_test (its tables must already exist: run npm run db:migrate against it). */
export const PG_URL = process.env.TEST_DATABASE_URL ?? ''
export function assertTestDb(url: string) {
  if (!url) throw new Error('PG_TEST=1 needs TEST_DATABASE_URL pointing at a separate test database.')
  if (!/test/i.test(new URL(url).pathname)) throw new Error('Refusing to run tests against a database whose name does not contain "test": they empty the tables.')
}
export async function emptyPg(url = PG_URL) {
  assertTestDb(url)
  const c = new pg.Client(poolConfig(url)); await c.connect(); await c.query('DELETE FROM organizations'); await c.query('DELETE FROM users'); await c.end()
}
/** In-memory store by default; set MYSQL_TEST=1 or PG_TEST=1 to run the same tests against a real MySQL/MariaDB or PostgreSQL test database (emptied first). */
export async function freshStore(): Promise<Persistence> {
  if (process.env.PG_TEST) { await emptyPg(); return PgStore.connect(PG_URL) }
  if (!process.env.MYSQL_TEST) return new Store(null)
  if (MY.database === 'sentinel') throw new Error('Refusing to run tests against the real "sentinel" database: they empty the tables. Use a separate database (default: sentinel_test).')
  const c = await mysql.createConnection(MY); await c.query('DELETE FROM organizations'); await c.query('DELETE FROM users'); await c.end()
  return MysqlStore.connect(MY)
}

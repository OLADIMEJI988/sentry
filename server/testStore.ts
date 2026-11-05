import mysql from 'mysql2/promise'
import { MysqlStore, type MysqlConfig } from './mysqlStore'
import { Store, type Persistence } from './store'
export const MY: MysqlConfig = { host: '127.0.0.1', port: Number(process.env.MYSQL_PORT ?? 3307), user: process.env.MYSQL_USER ?? 'root', password: process.env.MYSQL_PASSWORD ?? '', database: process.env.MYSQL_TEST_DB ?? 'sentinel_test' }
/** In-memory store by default; set MYSQL_TEST=1 to run the same tests against a real MySQL/MariaDB test database (emptied first). */
export async function freshStore(): Promise<Persistence> {
  if (!process.env.MYSQL_TEST) return new Store(null)
  if (MY.database === 'sentinel') throw new Error('Refusing to run tests against the real "sentinel" database: they empty the tables. Use a separate database (default: sentinel_test).')
  const c = await mysql.createConnection(MY); await c.query('DELETE FROM organizations'); await c.query('DELETE FROM users'); await c.end()
  return MysqlStore.connect(MY)
}

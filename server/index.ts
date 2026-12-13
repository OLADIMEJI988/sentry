import { createApp } from './app'
import { loadEnv } from './env'
import { MysqlStore } from './mysqlStore'
import { describeUrl, PgStore } from './pgStore'
import { Store, type Persistence } from './store'
loadEnv()
// Render (and most hosts) tell the app which port to use through PORT; 3001 is only the local default.
const port = Number(process.env.PORT ?? 3001)
const production = process.env.NODE_ENV === 'production'

async function openStore(): Promise<{ store: Persistence; label: string }> {
  const kind = (process.env.STORE ?? '').trim().toLowerCase()
  if (kind === 'postgres' || kind === 'postgresql') {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('STORE=postgres needs DATABASE_URL (the PostgreSQL connection string, e.g. from Neon).')
    const store = await PgStore.connect(url, process.env.SENTINEL_SECRET)
    console.log(`Connected to PostgreSQL ${describeUrl(url)} (${store.db.users.length} users, ${Object.keys(store.db.orgs).length} organizations)`)
    return { store, label: 'PostgreSQL' }
  }
  if (kind === 'mysql') {
    const cfg = { host: process.env.MYSQL_HOST ?? '127.0.0.1', port: Number(process.env.MYSQL_PORT ?? 3306), user: process.env.MYSQL_USER ?? 'root', password: process.env.MYSQL_PASSWORD ?? '', database: process.env.MYSQL_DATABASE ?? 'sentinel' }
    const store = await MysqlStore.connect(cfg, process.env.SENTINEL_SECRET)
    console.log(`Connected to MySQL ${cfg.host}:${cfg.port}/${cfg.database} (${store.db.users.length} users, ${Object.keys(store.db.orgs).length} organizations)`)
    return { store, label: 'MySQL' }
  }
  // The JSON file lives on the server's own disk, which hosts like Render wipe on every deploy. Never fall back to it silently in production.
  if (production && process.env.ALLOW_JSON_STORE !== '1') throw new Error('STORE is not set. In production set STORE=postgres and DATABASE_URL, otherwise every user and record would be lost at the next deploy.')
  const file = process.env.DB_FILE ?? 'server/data/db.json'
  return { store: new Store(file), label: `JSON file ${file}` }
}

async function main() {
  // Without a fixed secret, login tokens would be signed with a throwaway one and everyone signed out at every restart.
  if (production && (process.env.SENTINEL_SECRET ?? '').length < 32) throw new Error('SENTINEL_SECRET must be set to a random string of at least 32 characters in production.')
  const { store, label } = await openStore()
  const server = createApp(store).listen(port, () => console.log(`Sentry API on port ${port} (storage: ${label})`))
  // Hosts send SIGTERM on every deploy: stop taking requests, let in-flight ones finish, release the database connections.
  process.once('SIGTERM', () => { console.log('SIGTERM: shutting down'); server.close(() => { Promise.resolve(store.close?.()).finally(() => process.exit(0)) }); setTimeout(() => process.exit(0), 10_000).unref() })
}
main().catch(e => { console.error(`\nCould not start the Sentry API: ${e instanceof Error ? e.message : e}\n`); process.exit(1) })

import { createApp } from './app'
import { loadEnv } from './env'
import { MysqlStore } from './mysqlStore'
import { Store } from './store'
loadEnv()
const port = Number(process.env.PORT ?? 3001)
async function main() {
  if (process.env.STORE === 'mysql') {
    const cfg = { host: process.env.MYSQL_HOST ?? '127.0.0.1', port: Number(process.env.MYSQL_PORT ?? 3306), user: process.env.MYSQL_USER ?? 'root', password: process.env.MYSQL_PASSWORD ?? '', database: process.env.MYSQL_DATABASE ?? 'sentinel' }
    const store = await MysqlStore.connect(cfg, process.env.SENTINEL_SECRET)
    console.log(`Connected to MySQL ${cfg.host}:${cfg.port}/${cfg.database} (${store.db.users.length} users, ${Object.keys(store.db.orgs).length} organizations)`)
    createApp(store).listen(port, () => console.log(`Sentry API on http://localhost:${port} (storage: MySQL)`))
  } else {
    const file = process.env.DB_FILE ?? 'server/data/db.json'
    createApp(new Store(file)).listen(port, () => console.log(`Sentry API on http://localhost:${port} (storage: JSON file ${file})`))
  }
}
main().catch(e => { console.error(`\nCould not start the Sentry API: ${e instanceof Error ? e.message : e}\n`); process.exit(1) })

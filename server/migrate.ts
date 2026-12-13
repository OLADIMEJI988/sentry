// Creates the Sentry tables in PostgreSQL (Neon). Usage:  npm run db:migrate
// Reads DATABASE_URL from the environment or .env. Safe to run repeatedly: it only creates what is missing and never drops anything.
import fs from 'node:fs'
import pg from 'pg'
import { loadEnv } from './env'
import { DEFS } from './mysqlStore'
import { describeUrl, poolConfig } from './pgStore'

loadEnv()
async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set. Put the Neon connection string in the environment first.')
  const sql = fs.readFileSync(new URL('../database/sentinel_schema_postgres.sql', import.meta.url), 'utf8')
  const client = new pg.Client(poolConfig(url))
  console.log(`Connecting to ${describeUrl(url)} ...`)
  await client.connect()
  try {
    await client.query(sql)
    const { rows } = await client.query("SELECT table_name AS n FROM information_schema.tables WHERE table_schema = current_schema()")
    const have = new Set(rows.map(r => String(r.n))), missing = DEFS.map(d => d.table).filter(t => !have.has(t))
    if (missing.length) throw new Error(`Migration ran but these tables are still missing: ${missing.join(', ')}`)
    console.log(`Done. All ${DEFS.length} tables exist: ${DEFS.map(d => d.table).join(', ')}`)
  } finally { await client.end() }
}
main().catch(e => { console.error(`\nMigration failed: ${e instanceof Error ? e.message : e}\n`); process.exit(1) })

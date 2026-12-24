import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { PlanId } from '../src/data/plans'
import type { Analysis, MaintenanceRecord, OrgAsset, OrgInvestigation, Organization, Reading } from '../src/types'
export interface User { id: string; email: string; name: string; salt: string; hash: string; createdAt?: number; /** Subscription plan (src/data/plans.ts). Missing = free. */ plan?: PlanId; /** Bumped whenever the password changes; sign-in tokens carry the value they were issued with, so older tokens stop working. Missing = 0. */ sessionVersion?: number; /** Google's stable account id (`sub`) once linked. An account created with Google has empty salt and hash (no password). */ googleSub?: string; googlePicture?: string }
export interface OrgData { createdAt?: number; org: Organization; members: { userId: string; role: string }[]; assets: OrgAsset[]; readings: Reading[]; analyses: Record<string, Analysis>; investigations: OrgInvestigation[]; maintenance: MaintenanceRecord[] }
export interface DB { secret: string; users: User[]; orgs: Record<string, OrgData> }
/** What the API needs from storage. `save()` may be async: routes await it before replying, so a success response means the data is stored. */
export interface Persistence { db: DB; save(): void | Promise<void>; /** Optional: proves the database is reachable (used by /api/health). */ ping?(): Promise<void>; /** Optional: releases database connections on shutdown. */ close?(): Promise<void> }
/** JSON-file persistence behind a tiny interface. Replace with SQL/Postgres without touching routes or service logic. Pass null for an in-memory store (tests). */
export class Store implements Persistence {
  db: DB
  constructor(private file: string | null) {
    this.db = { secret: crypto.randomBytes(32).toString('hex'), users: [], orgs: {} }
    if (file && fs.existsSync(file)) this.db = JSON.parse(fs.readFileSync(file, 'utf8'))
    else this.save()
  }
  save() {
    if (!this.file) return
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(this.db)); fs.renameSync(tmp, this.file) // atomic replace
  }
}

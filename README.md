# SENTRY — Predictive Maintenance Intelligence Platform

A full-stack web application for reliability engineers: see what changed, how unusual it is, the supporting evidence, and where to record the investigation.

Sentry has two halves:

- **Web app** (React + Vite): organization workspaces, asset and reading management, analysis, alerts, investigations and maintenance.
- **API** (Express + TypeScript, `server/`): accounts, sign-in, multi-organization tenancy, role-based permissions, server-side analysis and scheduling, and persistent storage in a JSON file, MySQL / MariaDB, or PostgreSQL (Neon).

You can use Sentry three ways:

| Mode | How | Where data lives |
|---|---|---|
| **Signed in** (recommended) | Create an account or sign in at `/login` | On the server. The server is the source of truth and enforces roles |
| **Local mode** | Use the app without an account | In your browser only (`localStorage`). Needs no backend |
| **Demo workspace** | "Explore the demo workspace" on the first screen | Generated in the browser: the fictional Northfield Energy Complex, 1,248 assets |

## Tech stack

- **Frontend:** React 19, React Router 7, TypeScript, Vite 7, Tailwind CSS 4, Recharts, Framer Motion
- **Backend:** Node.js, Express 5, TypeScript (run with `tsx`), `mysql2`
- **Storage:** JSON file (default), MySQL / MariaDB, or PostgreSQL (`STORE=postgres`, used for the Render + Neon deployment)
- **Tests:** Vitest and Testing Library

## Getting started

Requirements: Node.js and npm. MySQL or MariaDB (for example XAMPP) is optional.

```bash
npm install
cp .env.example .env     # then edit it, see "Configuration" below
npm run dev:all          # API (port 3001) + web app together; open the URL Vite prints
```

`.env.example` ships set for MySQL (`STORE=mysql`). If you do not want MySQL yet, delete the `STORE=mysql` line from your `.env` (or delete `.env`) and the API will store data in a JSON file instead. See [Storing data in MySQL / MariaDB](#storing-data-in-mysql--mariadb-phpmyadmin) to set up the database.

| Command | What it does |
|---|---|
| `npm run dev:all` | API (watch mode) and web app together |
| `npm run server` | API once, on port 3001 |
| `npm run dev:server` | API in watch mode (restarts when server files change) |
| `npm run dev` | Web app only. Runs in local mode unless the API is also running |
| `npm run build` | Type-check and production build of the web app |
| `npm run preview` | Serve the production build locally |
| `npm test` | Frontend and API tests (no database needed) |
| `npm run db:migrate` | Creates the PostgreSQL tables from `database/sentinel_schema_postgres.sql` (needs `DATABASE_URL`) |

In development, Vite proxies `/api` to `http://localhost:3001`, so the web app and API work together without extra setup. If the API is not reachable, sign-in shows "Cannot reach the Sentry server. Check that it is running (`npm run server`)."

## Configuration

The API reads `.env` from the project root at startup. Real environment variables win over the file. `.env` is git-ignored; only `.env.example` is committed.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | API port |
| `STORE` | JSON file | `mysql` for MySQL / MariaDB, `postgres` for PostgreSQL (Neon). In production the API refuses to start without one of them |
| `DATABASE_URL` | none | PostgreSQL connection string (when `STORE=postgres`). Create the tables first with `npm run db:migrate` |
| `CORS_ORIGINS` | none | Comma-separated web addresses allowed to call the API from another address (e.g. the Render web app). Not needed locally |
| `TRUST_PROXY` | off | Number of reverse proxies in front of the API (`1` on Render) |
| `NODE_ENV` | | `production` turns off the in-app password reset and requires `SENTINEL_SECRET` |
| `DB_FILE` | `server/data/db.json` | JSON store location (when `STORE` is not `mysql`) |
| `MYSQL_HOST` | `127.0.0.1` | MySQL host |
| `MYSQL_PORT` | `3306` (`.env.example` sets `3307`) | MySQL port |
| `MYSQL_USER` | `root` | MySQL user |
| `MYSQL_PASSWORD` | empty | MySQL password |
| `MYSQL_DATABASE` | `sentinel` | MySQL database name |
| `SENTINEL_SECRET` | generated | Secret used to sign login tokens. **Set a long random value in any real deployment** |
| `VITE_API_URL` | empty (same origin, via the Vite proxy) | Web app → API base URL when they are not served together |

If `SENTINEL_SECRET` is not set, the JSON store generates one and keeps it in its data file. With MySQL a new random one is generated on every start, so everyone is signed out whenever the API restarts. Set it explicitly for stable sessions.

## Project structure

```
src/
  api/          API client (token handling, error mapping)
  app/          router, workspace state (local + server), insights, theme, investigation store
  analysis/     analyzeAsset() rules and the insights layer
  components/   UI primitives, charts, search, modals, empty-state illustrations
  data/         demo workspace data and equipment-type templates
  hooks/ layouts/ pages/ types/ utils/
server/
  index.ts      entry point: loads .env, picks storage, starts the API
  app.ts        Express routes and the authenticated org-route wrapper
  auth.ts       password hashing and signed tokens
  service.ts    domain logic and validation (analysis and scheduling run here)
  store.ts      JSON-file storage      mysqlStore.ts   MySQL storage
  env.ts        minimal .env loader
database/
  sentinel_schema.sql            MySQL / MariaDB schema
  sentinel_schema_postgres.sql   PostgreSQL schema (same tables)
public/                 favicon and logos
```

## Web app routes

Organization workspace (signed in or local mode):
`/` Overview · `/assets` Assets · `/assets/new` Add asset · `/assets/:id` Asset detail · `/readings` Reading schedule · `/readings/:id` Enter readings · `/investigations` · `/investigations/:id` · `/alerts` · `/maintenance` · `/settings` · `/billing` · `/login`

Demo workspace:
`/` Overview · `/assets` Explorer · `/assets/:id` Detail + telemetry · `/investigations` · `/investigations/:id` Workspace · `/alerts` · `/maintenance`

## Backend (`server/`)

A real HTTP API (Express + TypeScript, run with `tsx`) behind the app. **Signed in, the server is the source of truth**; without an account the app runs in local mode, which is also how the offline demo works.

- `server/store.ts` JSON-file persistence (`server/data/db.json`, atomic writes) behind a small `Store` class, so storage can be swapped without touching routes. `server/mysqlStore.ts` is the MySQL implementation of the same interface.
- `server/auth.ts` scrypt password hashing (minimum 8 characters) and HMAC-signed tokens with a 7-day expiry. The web app keeps the token in browser storage.
- `server/service.ts` all domain logic and validation. **Analysis and scheduling run on the server**, using the same `analyzeAsset` as the client.
- `server/app.ts` routes. Request bodies are limited to 5 MB.
- **Tenancy:** every organization route resolves the organization from the caller's own memberships. Non-members get `404`; a role without permission gets `403`.
- Every organization response includes the full `workspace` snapshot, which the web app adopts as its state.

### Roles

| Role | Can do |
|---|---|
| Owner, Admin | everything, including organization settings and members (only the Owner deletes the organization) |
| Maintenance Manager | assets, readings, investigations, work orders |
| Reliability Engineer | readings, investigations, work orders |
| Technician | record readings, update maintenance status |
| Viewer | read only |

### API

`Access` is the capability a route needs: `read` (any member), `org` (Owner/Admin), `assets` (Owner, Admin, Maintenance Manager), `records` (plus Reliability Engineer and Technician), `investigate` (Owner, Admin, Maintenance Manager, Reliability Engineer).

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/health` | public | Liveness check |
| `POST /api/auth/register` | public | Create an account; returns a token and the session |
| `POST /api/auth/login` | public | Sign in; returns a token and the session |
| `POST /api/auth/change-password` | signed in | Change the password (`currentPassword`, `newPassword`). Checks the current password, rate-limits wrong guesses, ends every session |
| `GET /api/auth/google/start`, `/callback` | public | "Continue with Google" (OpenID Connect, run by the server). Off until configured; see `.env.example` and DEPLOY.md |
| `POST /api/auth/google/exchange`, `/link` | public, one-time code | Returns the same session as login. `/link` asks for the existing password the first time a password account uses Google |
| `POST /api/auth/reset-password` | public, see below | Signed-out reset (`email`, `newPassword`). Only available while the in-app reset is switched on |
| `GET /api/me` | signed in | Current user and organization memberships |
| `POST /api/orgs` | signed in | Create an organization (the creator becomes Owner). `403` once the plan's organization limit is reached |
| `PUT /api/plan` | signed in | Change the account's plan (`{ "plan": "startup" }`). `409` if current usage would not fit the target plan |
| `GET /api/orgs/:orgId` | read | Workspace snapshot |
| `PATCH /api/orgs/:orgId` | org | Edit organization settings |
| `DELETE /api/orgs/:orgId` | org (Owner only) | Delete the organization |
| `POST /api/orgs/:orgId/members` | org | Add a team member who already has an account. `403` once the owner's plan is full |
| `POST /api/orgs/:orgId/assets` | assets | Add an asset |
| `POST /api/orgs/:orgId/assets/bulk` | assets | Add assets in bulk (CSV import) |
| `PATCH /api/orgs/:orgId/assets/:id` | assets | Edit an asset, lifecycle or expected ranges (re-analyzes readings) |
| `POST /api/orgs/:orgId/readings` | records | Submit a reading |
| `POST /api/orgs/:orgId/readings/import` | records | Import readings (CSV) |
| `POST /api/orgs/:orgId/investigations` | investigate | Open an investigation |
| `PATCH /api/orgs/:orgId/investigations/:id` | investigate | Change investigation status |
| `POST /api/orgs/:orgId/investigations/:id/notes` | investigate | Add a note |
| `POST /api/orgs/:orgId/maintenance` | investigate | Create a work order |
| `PATCH /api/orgs/:orgId/maintenance/:id` | records | Change work-order status |

### Storing data in MySQL / MariaDB (phpMyAdmin)

1. Create the database and import `database/sentinel_schema.sql` (phpMyAdmin: Import tab). Importing creates the `sentinel` database and 11 tables.
2. `.env` in the project root tells the API where MySQL is. `.env.example` is set for a default XAMPP-style install: `STORE=mysql`, host `127.0.0.1`, **port 3307**, user `root`, empty password, database `sentinel`. Edit `MYSQL_USER` / `MYSQL_PASSWORD` if yours differ. Remove `STORE=mysql` to use the JSON file instead.
3. `npm run dev:all`. The API prints `Connected to MySQL ...`; if it cannot, it says why (wrong port, wrong login, missing database or missing tables).

How it works (`server/mysqlStore.ts`): the API keeps a working copy in memory (one server process), loads it from MySQL at startup, and on every change writes only the changed rows in one transaction; it replies only after the commit. Do not edit the tables by hand while the API is running: it will not see the change until restart.

### SQL database schema (`database/sentinel_schema.sql`)

A MySQL/MariaDB schema for phpMyAdmin (Import tab → choose the file → Go). It creates the `sentinel` database and 11 tables for users, organizations, memberships, assets, signals, readings, analyses, investigations, notes and maintenance, with foreign keys that cascade from `organizations`. Tested by importing into MariaDB 10.11 twice (re-runnable) and checking constraints.

## Mastra AI (chat assistant)

A signed-in workspace on the Startup, Growth or Enterprise plan gets an AI chat (header star, `/ai`). The Free plan sees an upgrade banner and the API refuses its requests. Entitlement is the plan flag `features.aiChat` in `src/data/plans.ts`, read through `planHasAi()`; the plan that counts is the **organization owner's** (the same rule as the people limit), checked on the server in `server/ai/routes.ts` on every AI request.

- **Where things live** (`server/ai/`): `routes.ts` (authenticated endpoints under `/api/orgs/:orgId/ai/...`), `scope.ts` (one request = one organization, one person, one role), `data.ts` (read-only, bounded views of the live workspace built on the same analysis the UI shows), `tools.ts` (Mastra tools), `proposals.ts` (actions), `runtime.ts` (agent, memory, storage), `knowledge/` (equipment knowledge base).
- **Isolation.** The model only ever gets tools bound to the caller's own organization; conversations are stored under `organization:user` and every thread route re-checks ownership. The browser sends only a conversation id and the newest message; identity, organization, role, memory and step limits are built on the server.
- **Actions need confirmation.** The assistant can only *propose* an engineer note, work order or investigation. The person confirms with a button, which calls an ordinary authenticated endpoint that re-checks their current role and runs the same service function as the normal form.
- **Knowledge base.** `server/ai/knowledge/entries/*.json` hold original summaries of cited technical sources (source, publisher, URL or document reference, revision, date read, section). `npm run kb:check` validates them and prints coverage. Keyword search always works; `npm run kb:ingest` (needs `OPENAI_API_KEY`) builds the semantic index and skips entries whose content has not changed. Add or correct knowledge by editing the JSON and re-running both. Cite only sources you have read, and summarise rather than copy.
- **Configuration.** `ANTHROPIC_API_KEY` (chat) and optionally `OPENAI_API_KEY` (embeddings), server-side only. See `.env.example`.
- **Usage limits per plan** are not imposed yet. The place to add them is the `resolve()` function in `routes.ts`, which already knows the plan.

## Testing

`npm test` runs the frontend tests (routes, interactions, telemetry, analysis, CSV, time zones) and the API tests (auth, tenancy, roles, persistence) with no database.

To run the API tests against MySQL, create a **separate** `sentinel_test` database from the schema and run `MYSQL_TEST=1 MYSQL_PORT=3307 npm test`. The tests empty that database, and refuse to run against `sentinel`.

## Plans and limits

`src/data/plans.ts` is the single source of truth, imported by both the web app and the API, so what the UI shows is what the server enforces.

| Plan | Price / month | Organizations | People per organization |
|---|---|---|---|
| Free | $0 | 1 | 2 (owner + 1) |
| Startup | $29 | 3 | 3 (owner + 2) |
| Growth | $99 | 10 | 15 |
| Enterprise | $299 | 50 | 100 |

- The plan belongs to the **account** (`users.plan`; local mode keeps it in `localStorage` under `sentinel.plan`). Organizations are limited per owner; people per organization follow the organization **owner's** plan.
- Signed in and local mode are counted separately, so a Free user gets one organization in each.
- Only organizations the user **owns** count; ones they were invited to do not.
- To change a number, edit that plan's `limits`. To add a plan, add its id to `PLAN_IDS` and an entry to `PLANS`. To add a new kind of limit, add it to `PlanLimits`, give each plan a value, add a `LIMIT_ROWS` entry (comparison table) and enforce it where the thing is created.
- UI: the organization switcher (`components/OrgSwitcher.tsx`) shows plan, usage and either "New organization" or an upgrade prompt; `/billing` (`pages/billing.tsx`) has the plans and comparison table; Settings > Team shows the people limit.
- Existing accounts default to Free. Anyone already over a limit keeps what they have but cannot add more. Existing MySQL databases get the `users.plan` column added automatically on start.
- **No payment provider is connected.** `PUT /api/plan` changes the plan directly and the billing page says so (`PAYMENTS_CONNECTED` in `plans.ts`). Before charging real money, set the plan from a payment provider's confirmation instead and restrict this endpoint. Highlights such as "Email support" are display only; only the organization and people limits are enforced.

## Workspace model (organization-driven)

Sentry starts with an **empty organization**: setup → add asset → recommended readings and frequency → enter readings → analysis. State lives in `src/app/workspace.tsx` (organization, assets, readings, analyses). Signed in, it is loaded from and saved through the API; in local mode it is persisted to `localStorage`.

- `src/data/equipment.ts` equipment-type templates (signals, default ranges) and the reading-interval recommendation.
- `src/analysis/analyze.ts` `analyzeAsset(asset, readings)`: deterministic rules behind an async interface, so a real ML/AI service can replace it. It reports data sufficiency, not a made-up confidence percentage. The same function runs in the browser (local mode) and on the server (signed in).
- The Northfield Energy Complex / 1,248-asset dataset is an **optional demo workspace** ("Explore the demo workspace" on the first screen, "Exit demo" in the sidebar).
- Real-organization asset page (`src/pages/orgDetail.tsx`): assessment, readings chart against the expected range, lifecycle control, and maintenance (Required → Scheduled → In progress → Completed). In progress pauses readings; Completed resumes monitoring and makes a verification reading due.
- Investigations (`src/pages/orgWork.tsx`): opened from an asset or alert, with the six-step status, evidence from the analysis, suggested checks (not automated decisions) and notes attributed to the author.
- Alerts are **derived** (`deriveAlerts` in `workspace.tsx`) from analyses and the reading schedule, never stored, so they disappear when the cause does. Overview lists assets that have returned to normal.
- Settings (`src/pages/orgSettings.tsx`): edit the organization, manage team members and roles, and reset the workspace. Expected ranges are editable per asset and saving re-analyzes existing readings. Roles are enforced by the server when signed in; in local mode they are only recorded.
- Condition rules (`src/analysis/signal.ts` + `analyze.ts`): each signal is read from its own series against its operating band, in both directions: outside the range (and for how many readings in a row), moved from its baseline, just back inside after an excursion, or on a sustained rate of change that would reach a limit within four scheduled intervals (a simple projection, explicitly not a validated prediction). The condition follows from explicit rules over those facts, not a points total, so it does not depend on how many signals an asset has. A signal missing from the latest reading is still assessed from its last value and says so.
- Work orders (`OrgWorkOrderModal`): priority, assignee from the team list, description, and a link to the originating investigation, which lists its work orders.
- Multiple organizations: the top-bar switcher switches between separate workspaces (each organization's assets, readings, investigations and maintenance are stored apart). "New organization" starts another from zero while the plan allows it (see Plans and limits).
- CSV import (`src/utils/csv.ts`): readings (Readings page: `asset_id,date,<signal columns>`) and assets (Assets page: `asset_id,name,type` + optional criticality, manufacturer, model, serial, location, system). Quoted values containing commas are supported (not values spanning several lines). Bad rows are reported with their file line numbers, never dropped silently. Readings with the same asset and date as an existing one are ignored; imported assets are re-analyzed; imported equipment gets signals and a reading interval from its type and criticality.
- Default reading time (Settings): future readings are scheduled for that time of day in the organization's timezone, DST-aware (`src/utils/time.ts`). Times shown in the UI (`when()`) also use the organization's timezone; the timezone field is validated against the browser's IANA list. Chart axis dates, alert dates and the Due today / Overdue day boundary also use the organization's timezone.
- **Demo-parity layer** (`src/analysis/insights.ts`, `src/app/insights.ts`): everything the organization pages explain is derived from the organization's own readings, never stored or copied from the demo: per-signal baseline/trend/deviation start (same assessment as the analysis), sensor quality (missing values, schedule, history), review-priority score (severity + rate + duration + supporting signals, scaled by how complete the readings are; stale readings are called out in the summary but never rank an asset lower), plain-language summaries, change events, systems (from each asset's `system`, blank = "Unassigned"), facility status and workspace search. Overview, Assets (search + Status/System/Type/Signal filters + Trend), asset detail context sections, Investigations, Alerts (incl. Resolved) and Maintenance (Active / Completed / Upcoming inspections) use it.
- Resolved alerts are the organization's Resolved/Closed investigations. Upcoming inspections are the next scheduled readings from each active asset's schedule (no dates are invented).
- Empty states use a shared `EmptyState` component with a family of inline SVG illustrations (`src/components/EmptyIllustrations.tsx`) that follow the light and dark themes.

## Demo workspace and scenarios

All demo data is local mock data for a fictional facility (Northfield Energy Complex). It never touches the server.

- Facility totals are counted from `assets` in `src/data/assets.ts`: 10 named scenario assets plus a deterministic generated fleet (1,248 total: 1,187 normal / 43 investigate / 18 critical). Generated assets are flagged `background` and are excluded from the Overview attention list and system view.
- Telemetry is generated deterministically: P-204 vibration moves from stable to deviation to anomaly (+47%), M-031 temperature rises, M-042 has gaps. Telemetry for non-normal fleet assets drifts on their primary signal by the change in their summary, so charts agree with status.
- `T-021` vibration simulates a failed telemetry retrieval on first load ("Telemetry unavailable"); Retry recovers it. Reload to see it again.
- Wording separates observed evidence from interpretation ("investigation recommended", "warrants inspection"). Review order is `priorityScore()` in `src/data/assets.ts`.
- The bell opens a Notifications drawer; the work-order form is a modal.

## Security notes

- `.env` and the JSON data file (`server/data/db.json`, which contains password hashes and the token-signing secret) are git-ignored. Never commit them.
- Set `SENTINEL_SECRET` to a long random value in any real deployment.

### Password changes

- **Signed in** (Settings > Reset Password): the current password is verified on the server before anything changes. The new password is hashed with the same scrypt scheme as sign-up and stored; the account's `session_version` is bumped, which makes every token issued earlier (this browser's included) stop working. The app then signs the person out and they sign in again.
- **Signed out** (Sign In > "Reset Password" on the incorrect-password notice): this needs proof that the caller owns the email address, and until email recovery exists there is none. So the route is **on in development and off when `NODE_ENV=production`** (override with `SENTINEL_INAPP_RESET=1|0`). While on, anyone who knows an email address can set that account's password, so never enable it on a server that holds real accounts.
- Passwords must be 8 to 128 characters (`src/data/passwordPolicy.ts`, enforced by the API).
- Email recovery (planned) replaces the `inAppRecovery` proof in `server/accounts.ts` with a check of a single-use, time-limited emailed token. The routes, forms and session handling stay as they are.
- Existing MySQL databases get the new `users.session_version` column automatically on the next start.

## Known gaps before production use

Single-process server with an in-memory working copy, no rate limiting or HTTPS termination, token kept in browser storage, no email-based password recovery or email verification, members must already have an account, no audit log.

## Deploying

Production runs as two Render services (API and static web app) plus a Neon PostgreSQL database. See [DEPLOY.md](DEPLOY.md) and `render.yaml`.

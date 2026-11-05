# SENTRY — Predictive Maintenance Intelligence Platform

A frontend prototype for reliability engineers: see what changed, how unusual it is, the supporting evidence, and where to record the investigation. All data is local mock data for a fictional facility (Northfield Energy Complex).

## Run
```bash
npm install
npm run dev:all  # API (port 3001) + web app together; open the URL Vite prints
# or in two terminals: npm run server   and   npm run dev
npm run dev      # web app only (local mode, no account)
npm run build    # type-check + production build
npm test         # route, interaction and telemetry tests
```

## Routes
`/` Overview · `/assets` Explorer · `/assets/:id` Detail + telemetry · `/investigations` · `/investigations/:id` Workspace · `/alerts` · `/maintenance`

## Structure
- `src/data` typed mock domain data (assets, telemetry generator, maintenance, alerts, work orders)
- `src/app` router and the investigation store (persisted to localStorage)
- `src/components` UI primitives and the telemetry chart · `src/pages` page composition
- `src/types` shared domain types

## Notes
- Telemetry is generated deterministically; P-204 vibration moves from stable to deviation to anomaly (+47%), M-031 temperature rises, M-042 has gaps.
- Wording separates observed evidence from interpretation ("investigation recommended", "warrants inspection").
- Review order is `priorityScore()` in `src/data/assets.ts`.

## Fleet and demo scenarios
- Facility totals are counted from `assets` in `src/data/assets.ts`: 10 named scenario assets plus a deterministic generated fleet (1,248 total: 1,187 normal / 43 investigate / 18 critical). Generated assets are flagged `background` and are excluded from the Overview attention list and system view.
- Telemetry for non-normal fleet assets drifts on their primary signal by the change in their summary, so charts agree with status.
- `T-021` vibration simulates a failed telemetry retrieval on first load ("Telemetry unavailable"); Retry recovers it. Reload to see it again.
- The bell opens a Notifications drawer; the work-order form is a modal.

## Workspace model (organization-driven)
Sentry starts with an **empty organization**: setup → add asset → recommended readings and frequency → enter readings → analysis. State lives in `src/app/workspace.tsx` (organization, assets, readings, analyses; persisted locally, structured for a future backend).
- `src/data/equipment.ts` equipment-type templates (signals, default ranges) and the reading-interval recommendation.
- `src/analysis/analyze.ts` `analyzeAsset(asset, readings)`: deterministic rules behind an async interface, so a real ML/AI service can replace it. It reports data sufficiency, not a made-up confidence percentage.
- The Northfield Energy Complex / 1,248-asset dataset is an **optional demo workspace** ("Explore the demo workspace" on first screen, "Exit demo" in the sidebar).
- Real-organization asset page (`src/pages/orgDetail.tsx`): assessment, readings chart against the expected range, lifecycle control, and maintenance (Required → Scheduled → In progress → Completed). In progress pauses readings; Completed resumes monitoring and makes a verification reading due.
- Investigations (`src/pages/orgWork.tsx`): opened from an asset or alert, with the six-step status, evidence from the analysis, suggested checks (not automated decisions) and notes attributed to the organization owner.
- Alerts are **derived** (`deriveAlerts` in `workspace.tsx`) from analyses and the reading schedule, never stored, so they disappear when the cause does. Overview lists assets that have returned to normal.
- Settings (`src/pages/orgSettings.tsx`): edit the organization, record team members and roles (not yet enforced), and reset the workspace. Expected ranges are editable per asset and saving re-analyzes existing readings.
- Analysis also flags in-range readings trending toward their limit, as a simple projection and explicitly not a validated prediction.
- Work orders (`OrgWorkOrderModal`): priority, assignee from the team list, description, and a link to the originating investigation, which lists its work orders.
- Multiple organizations: the top-bar selector switches between separate workspaces (each org's assets, readings, investigations and maintenance are stored apart) and "+ New organization" starts another from zero.
- CSV import (`src/utils/csv.ts`): readings (Readings page: `asset_id,date,<signal columns>`) and assets (Assets page: `asset_id,name,type` + optional criticality, manufacturer, model, serial, location, system). Quoted values containing commas are supported (not values spanning several lines). Bad rows are reported with their file line numbers, never dropped silently. Readings with the same asset and date as an existing one are ignored; imported assets are re-analyzed; imported equipment gets signals and a reading interval from its type and criticality.
- Default reading time (Settings): future readings are scheduled for that time of day in the organization's timezone, DST-aware (`src/utils/time.ts`). Times shown in the UI (`when()`) also use the organization's timezone; the timezone field is validated against the browser's IANA list. Chart axis dates, alert dates and the Due today / Overdue day boundary also use the organization's timezone.
- **Demo-parity layer** (`src/analysis/insights.ts`, `src/app/insights.ts`): everything the organization pages explain is derived from the organization's own readings, never stored or copied from the demo: per-signal baseline/trend/deviation start, sensor quality (missing values, schedule, history), review-priority score (severity + rate + duration + supporting signals, scaled by sensor confidence), plain-language summaries, change events, systems (from each asset's `system`, blank = "Unassigned"), facility status and workspace search. Overview, Assets (search + Status/System/Type/Signal filters + Trend), asset detail context sections, Investigations, Alerts (incl. Resolved) and Maintenance (Active / Completed / Upcoming inspections) use it.
- Resolved alerts are the organization's Resolved/Closed investigations. Upcoming inspections are the next scheduled readings from each active asset's schedule (no dates are invented).
- Not built: permissions by role, backend/authentication.


## Backend (`server/`)
A real HTTP API (Express + TypeScript, run with `tsx`) behind the app. **Signed in, the server is the source of truth**; without an account the app runs in local mode (data stays in the browser), which is also how the offline demo works.
- `server/store.ts` JSON-file persistence (`server/data/db.json`, atomic writes) behind a small `Store` class: swap for SQL/Postgres without touching routes.
- `server/auth.ts` scrypt password hashing, HMAC-signed tokens (7-day expiry). `server/service.ts` all domain logic and validation; **analysis and scheduling run on the server** using the same `analyzeAsset` as the client. `server/app.ts` routes.
- Config: `PORT` (3001), `DB_FILE`, `SENTINEL_SECRET` (set this in any real deployment), `VITE_API_URL` (web app → API when not proxied).
- Tenancy: every organization route resolves the org from the caller's memberships. Non-members get 404; a role without permission gets 403.

| Role | Can do |
|---|---|
| Owner, Admin | everything, including organization settings and members (only Owner deletes the org) |
| Maintenance Manager | assets, readings, investigations, work orders |
| Reliability Engineer | readings, investigations, work orders |
| Technician | record readings, update maintenance status |
| Viewer | read only |

API: `POST /api/auth/register|login`, `GET /api/me`, `POST /api/orgs`, then under `/api/orgs/:orgId`: `GET`, `PATCH`, `DELETE`, `POST /members`, `POST /assets`, `POST /assets/bulk`, `PATCH /assets/:id`, `POST /readings`, `POST /readings/import`, `POST /investigations`, `PATCH /investigations/:id`, `POST /investigations/:id/notes`, `POST /maintenance`, `PATCH /maintenance/:id`. Every org response includes the full `workspace` snapshot.

### Storing data in MySQL / MariaDB (phpMyAdmin)
1. Create the database and import `database/sentinel_schema.sql` (phpMyAdmin: Import tab). Importing creates the `sentinel` database and 11 tables.
2. `.env` in the project root tells the API where MySQL is. It ships set for a default XAMPP-style install: `STORE=mysql`, host `127.0.0.1`, **port 3307**, user `root`, empty password, database `sentinel`. Edit `MYSQL_USER` / `MYSQL_PASSWORD` if yours differ. Delete `.env` (or remove `STORE=mysql`) to use the JSON file instead.
3. `npm run dev:all`. The API prints `Connected to MySQL ...`; if it cannot, it says why (wrong port, wrong login, missing database or missing tables).
How it works (`server/mysqlStore.ts`): the API keeps a working copy in memory (one server process), loads it from MySQL at startup, and on every change writes only the changed rows in one transaction; it replies only after the commit. Do not edit the tables by hand while the API is running: it will not see the change until restart.
Tests: `npm test` needs no database. To run the API tests against MySQL, create a **separate** `sentinel_test` database from the schema and run `MYSQL_TEST=1 MYSQL_PORT=3307 npm test` (the tests empty that database, and refuse to run against `sentinel`).

Known gaps before production use: single-process server with an in-memory working copy, no rate limiting or HTTPS termination, token kept in browser storage, no password reset or email verification, members must already have an account, no audit log.


## SQL database schema (`database/sentinel_schema.sql`)
A MySQL/MariaDB schema for phpMyAdmin (Import tab → choose the file → Go). It creates the `sentinel` database and 11 tables for users, organizations, memberships, assets, signals, readings, analyses, investigations, notes and maintenance, with foreign keys that cascade from `organizations`. Tested by importing into MariaDB 10.11 twice (re-runnable) and checking constraints.
The server uses it when `STORE=mysql` is set (see above).

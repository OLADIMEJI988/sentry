# Deploying Sentry: Render (API + web app) and Neon (PostgreSQL)

```
Browser ──► sentry-maintenance-web  (Render static site)  ──calls──►  sentry-maintenance-api  (Render web service)  ──►  Neon PostgreSQL
            VITE_API_URL points at the API                              DATABASE_URL points at Neon
                                                                        CORS_ORIGINS lists the web app's address
```

**Rules for secrets:** never paste a connection string, password or `SENTINEL_SECRET` into chat, an issue or a commit. They go only into Render's Environment tab (and, briefly, your own terminal). `.env` files are git-ignored; `git status` must not list one before you push.

## Every environment variable

| Variable | Service | Value | Where it comes from |
|---|---|---|---|
| `DATABASE_URL` | API | Neon **pooled** string (host contains `-pooler`) | Neon → Connect → Connection pooling **on** → Copy snippet |
| `CORS_ORIGINS` | API | `https://<web-service>.onrender.com` (comma-separate more, e.g. a custom domain) | The web service's address in Render. `https://`, no path; a trailing slash is tolerated |
| `SENTINEL_SECRET` | API | random, 32+ characters | **Render generates it** (render.yaml). Don't change it later: that signs everyone out |
| `STORE` | API | `postgres` | set by render.yaml |
| `NODE_ENV` | API | `production` | set by render.yaml |
| `TRUST_PROXY` | API | `1` | set by render.yaml |
| `PORT` | API | *(nothing to set)* | Render provides it; the API reads it |
| `VITE_API_URL` | Web | `https://<api-service>.onrender.com` | The API's address in Render, no trailing slash needed |
| `NODE_VERSION` | both | `22.13.0` | set by render.yaml |

Setup-only (your own PowerShell window, not Render): `DATABASE_URL` = the Neon **direct** string (no `-pooler`), used for `npm run db:migrate`.

## Order of steps

1. **Neon: create the database.** console.neon.tech → New project → region **AWS Europe Central 1 (Frankfurt)**, keep the default database `neondb`. Leave optional services off (only Postgres is used). Open **Connect** and keep both strings somewhere private: pooled (toggle on) and direct (toggle off).
2. **Create the tables.** Either:
   - **Neon SQL Editor (no terminal needed):** open the project's SQL Editor, paste all of `database/sentinel_schema_postgres.sql`, Run. Or
   - **From your computer**, in the project folder (PowerShell):
     ```powershell
     npm install
     $env:DATABASE_URL='<Neon DIRECT string, keep the single quotes>'
     npm run db:migrate
     ```
     Expect: `Done. All 11 tables exist: users, organizations, ...`. If it complains about `channel_binding`, delete `&channel_binding=require` from the end of the string and retry. Safe to run again.
3. **Push to GitHub.** `git status` first: no `.env` may be listed. Then commit and push.
4. **Render: create the Blueprint.** dashboard.render.com → New → **Blueprint** → pick the repo → Blueprint path `render.yaml`. Name it e.g. `sentry`. Render lists the two services and asks for three values:
   - `DATABASE_URL` → the Neon pooled string
   - `CORS_ORIGINS` → `https://sentry-maintenance-web.onrender.com` (the web service's address; if Render shows a different one once created, correct it, see step 7)
   - `VITE_API_URL` → `https://sentry-maintenance-api.onrender.com`
5. **Check the API.** Open `https://<api-service>.onrender.com/api/health`. You want `{"ok":true,"db":true}`. (The first request after idle can take about a minute.) `db:false` means `DATABASE_URL` is wrong. Look in the service's **Logs** for the first error line.
6. **Check the web app.** Open `https://<web-service>.onrender.com`. Create an account, create a workspace, refresh on a nested page such as `/assets`.
7. **If either address differs from what you typed** (Render adds a suffix when a name is taken): fix `CORS_ORIGINS` on the API and/or `VITE_API_URL` on the web service in each service's **Environment** tab. Saving redeploys it.
8. **Test properly:** register, sign out, sign in, reload (still signed in), add an asset, record a reading. In the browser's F12 → Console there must be no red CORS messages. Check Render **Logs** for both services.

## Google sign-in

**Upgrading an existing deployment: run the database migration BEFORE deploying this code** (`npm run db:migrate` with the direct Neon string, or paste `database/sentinel_schema_postgres.sql` into the Neon SQL Editor). It adds `users.google_sub` and `users.google_picture`. The API will not start without them. MySQL adds them by itself at startup.

In [Google Cloud Console](https://console.cloud.google.com/):

1. Create or pick a project.
2. Open **Google Auth Platform** (APIs & Services → OAuth consent screen). Under **Branding** set the app name, support email and developer contact. Under **Audience** choose **External**; while it is in "Testing", add each tester under **Test users**, and **Publish app** before real users arrive. Under **Data access** only `openid`, `email` and `profile` are needed.
3. **Clients → Create client → Web application.**
   - Authorized JavaScript origins: not needed (the server runs the whole flow).
   - Authorized redirect URIs: `http://localhost:5173/api/auth/google/callback` and `https://<api-service>.onrender.com/api/auth/google/callback`.
4. Copy the client ID and secret. Put them, with `GOOGLE_REDIRECT_URI` and `WEB_APP_URL`, in `.env` locally and in the API service's **Environment** tab on Render. Using a separate client for local and production is recommended.

## Things to know

- **Free services sleep** when idle; the first visit after a quiet spell is slow. Neon's free compute also suspends when idle and wakes in a few seconds. The API reconnects by itself.
- **Run one API instance only.** It keeps its data in memory and writes through to Neon, and its rate limiters are per-process. Don't enable scaling.
- **Forgotten passwords** cannot be reset in production: the in-app reset has no email proof, so the API switches it off when `NODE_ENV=production` (the screen says "not available on this server yet").
- **Changing `VITE_API_URL` needs a rebuild** (Render does this when you save the variable): the value is baked into the files at build time.
- **CORS errors** ("blocked by CORS policy") always mean `CORS_ORIGINS` does not contain the exact address shown in the browser's address bar (check `https`, `www.`, typos).
- The existing local setup is unchanged: `npm run dev:all` with MySQL as before. `STORE=postgres` is only used when set.

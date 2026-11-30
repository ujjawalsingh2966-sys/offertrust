# Deploying OfferTrust (GitHub, Neon, Vercel)

Run everything in PowerShell from the repo root. Nothing here writes secrets into the repo, and nothing changes your global git login.

## 1. Push to GitHub (`ujjawalsingh2966-sys/offertrust`)

The remote `origin` already points at `https://github.com/ujjawalsingh2966-sys/offertrust.git`. Create that (empty) repo in the browser first if it does not exist, or let `gh` create it (see below).

Authenticate as that account with `gh`, and scope the credential helper to this repo only so your global git login stays untouched:

```powershell
gh auth login --hostname github.com --git-protocol https --web
# In the browser, sign in as ujjawalsingh2966-sys. (Alternative: $env:GH_TOKEN='<PAT with repo scope>' and skip login.)
gh auth status
git config --local credential.https://github.com.helper "!gh auth git-credential"
git push -u origin main
```

If the repo does not exist yet, instead run: `gh repo create ujjawalsingh2966-sys/offertrust --public --source=. --remote=origin --push` (it errors if `origin` exists; run `git remote remove origin` first).

Avoid `https://<user>:<token>@github.com/...` URLs: the token ends up in `.git/config` and shell history.

When done:

```powershell
gh auth logout --hostname github.com
git config --local --unset credential.https://github.com.helper
```

Then check the GitHub Actions run (Actions tab) is green.

## 2. Neon database

1. https://console.neon.tech, create a project (region near your Vercel region).
2. Dashboard, Connect, tick "Connection pooling", copy the string. It looks like `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`. This is `DATABASE_URL`.

## 3. Vercel

Generate fresh production keys (prints to the terminal only):

```powershell
node scripts/gen-keys.ts
```

Log in as the right account, link the project, then add each variable. `vercel env add` reads the value from the terminal prompt, so nothing is stored in the repo or shell history. Choose **Production** (and untick Preview/Development, see gotchas).

```powershell
npm i -g vercel
vercel login
vercel link
vercel env add APP_URL production                 # https://<project>.vercel.app (set after first deploy if unknown, then redeploy)
vercel env add DATABASE_URL production            # Neon pooled string, sslmode=require
vercel env add DB_POOL_MAX production             # 5
vercel env add DOCUMENT_ENCRYPTION_KEY production # from gen-keys. Losing it makes stored documents unreadable
vercel env add SIGNING_PRIVATE_KEY production     # from gen-keys
vercel env add CRON_SECRET production             # from gen-keys
vercel env add K_THRESHOLD production             # 5
vercel env add SEED_PASSWORD production           # demo account password, min 10 chars
vercel env add BOOTSTRAP_ADMIN_EMAILS production  # admin@offertrust.demo
vercel env add BOOTSTRAP_ADMIN_PASSWORD production
vercel env add GEMINI_MODEL production            # optional, e.g. gemini-3.8-flash
vercel env add GEMINI_API_KEY production          # optional; without it uploads use the rules extractor only
```

`NODE_ENV` is set by Vercel (`production`). In the dashboard, Settings, General, set **Node.js Version to 24.x**.

Deploy:

```powershell
vercel --prod
```

The `vercel-build` script runs `node src/server/db/migrate.ts --if-deploy && next build`, so pending migrations apply before the new build is promoted. Copy the production URL, set `APP_URL` to it if you did not know it earlier, and run `vercel --prod` again.

## 4. Seed the demo data (from your laptop, against Neon)

The app has to be migrated (the Vercel build does this) before seeding. Seeding is idempotent.

```powershell
$env:DATABASE_URL='postgresql://...pooler...?sslmode=require'
$env:NODE_ENV='production'
$env:SEED_PASSWORD='<same value as in Vercel>'
npm run migrate
npx tsx scripts/seed.ts
Remove-Item Env:DATABASE_URL, Env:SEED_PASSWORD, Env:NODE_ENV
```

(`npm run seed` also works if the script exists in `package.json`.) The seed creates the demo users, including `admin@offertrust.demo`, all with `SEED_PASSWORD`. `npm run bootstrap:admin` is only needed for extra admins.

## 5. Smoke test the live URL

```powershell
$env:SMOKE_PASSWORD='<SEED_PASSWORD>'
npm run smoke -- https://<project>.vercel.app
Remove-Item Env:SMOKE_PASSWORD
```

It prints a PASS/FAIL table (never passwords or cookies) and exits 1 if any check fails. A "VERIFIED" failure usually means the database is not seeded.

## 6. README

Put the live URL at the top of `README.md` and commit it.

## First-deploy gotchas

- **`__Host-session` cookie needs https.** It is `Secure`, `Path=/`, no `Domain`. Use the `https://` Vercel URL; over plain http the browser drops it and login appears to do nothing.
- **`APP_URL` must equal the exact origin users browse** (including `https://`, no trailing path). The Origin check on POST routes compares against it, so a wrong value gives 403 on every form.
- **Production env is strict.** `DOCUMENT_ENCRYPTION_KEY`, `SIGNING_PRIVATE_KEY` and `CRON_SECRET` are required when `NODE_ENV=production`; missing ones fail the build or boot. `SEED_PASSWORD` is required to seed in production.
- **Migrations only run on a Vercel production build** (`VERCEL=1`, not `VERCEL_ENV=preview`), or when `RUN_MIGRATIONS=1`. CI and local `npm run build` never connect to a database. Keep the DB variables scoped to Production so preview deployments do not migrate your database.
- **Node version.** `package.json` allows `^22.12 || ^24`, but the scripts run `.ts` files directly, which needs Node 22.18+ or 24. Pin Node 24.x in Vercel.
- **Upload size.** The app caps PDFs at 4 MB (`PDF_MAX_BYTES`); Vercel Functions reject request bodies above 4.5 MB, so the app limit is hit first. Do not raise it.
- **`serverExternalPackages`.** `next.config.ts` lists `@electric-sql/pglite`; `pg` and `@node-rs/argon2` are external by Next default. `@node-rs/argon2` ships a native binary: install on Linux (Vercel does this on its own build, do not commit `node_modules`).
- **Neon.** Use the pooled string with `sslmode=require`, and keep `DB_POOL_MAX=5` so serverless instances stay under the connection limit. Neon scale-to-zero makes the first request after idle slow; run the smoke twice if the first run times out.
- **Cron.** Daily expiry is also done lazily on reads; Vercel Hobby cron runs at most once a day.

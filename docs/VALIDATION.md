# Validation evidence

Recorded on 1 December 2026 (IST). Results below are snapshots, not permanent guarantees. Inspect the current [main CI](https://github.com/ujjawalsingh2966-sys/offertrust/actions/workflows/ci.yml?query=branch%3Amain) before release.

## Latest checks (2 December 2026, IST)

- **GitHub CI on `5487408` ([run 46733951783](https://github.com/ujjawalsingh2966-sys/offertrust/actions/runs/46733951783)):** `build`, `test`, `audit`, `postgres`, and `e2e` all passed; `quality` failed solely on `npm run format:check` due to `next.config.ts` formatting (fixed in the follow-up commit).
- **Live Vercel & Neon verification (`https://offertrust-dinubihar.vercel.app`):**
  - Pinning `jose` to `^5.10.0` with a regenerated `package-lock.json` (`aa02253`) resolved CJS `require()` loading of `firebase-admin/auth` cleanly locally and deployed to production.
  - Verified HTTP `200` on `/api/health` (`{"status":"ok"}`), `/api/public-keys`, `/register`, redesigned `/` (`fa667c9` / `84fb116` launchpad), and redesigned `/verify/OT-2025-7K3M-Q9XA` (`5487408`).
  - Verified live `POST /api/auth/login` returning HTTP `200` + session cookie across all five evaluator demo accounts (`asha@students.example`, `hr@acme.example`, `companyadmin@acme.example`, `coordinator@demo-institute.example`, `admin@offertrust.demo`) with `Demo@12345!`.
- **Open live provider checks:** Live new-user Firebase verification email delivery, Google legacy recovery UI, real Vercel Gemini AI extraction (`GEMINI_API_KEY` output), and hosted image-only OCR execution remain to be explicitly exercised in a live browser journey.

## New implementation pass

See [FEATURE-VALIDATION.md](FEATURE-VALIDATION.md) for document evidence, compensation reconciliation, candidate-local similarity, Google-proof legacy recovery and current local checks. Previous run figures below are historical baselines, not results for later source changes.

## Automated baseline

Source: commit [9039bb5](https://github.com/ujjawalsingh2966-sys/offertrust/commit/9039bb5b9541939fbb6e1bd21a09cf38795ecfa8). Its six jobs passed in [main run 46527234302](https://github.com/ujjawalsingh2966-sys/offertrust/actions/runs/46527234302).

Detailed measured logs were inspected for [run 46525721300](https://github.com/ujjawalsingh2966-sys/offertrust/actions/runs/46525721300), commit 49d6683, which has the same application tree as 9039bb5.

| Check                       | Observed outcome                               | Scope                                                             |
| --------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Vitest                      | 545 passed across 69 files                     | Unit, service integration and security checks.                    |
| Playwright                  | 24 passed                                      | Browser journeys and configured axe checks.                       |
| PostgreSQL                  | 4 passed                                       | Audit-chain locking, rollback, head consistency and immutability. |
| Line coverage               | 93.02 percent                                  | src/server only; not the entire user interface.                   |
| Branch coverage             | 81.31 percent                                  | src/server V8 coverage.                                           |
| Quality/build               | Passed                                         | Formatting, lint, TypeScript and production build.                |
| Production dependency audit | Passed; local audit found zero vulnerabilities | npm audit --omit=dev; not an application penetration test.        |

Test counts are not a comparable quality score across projects. The simultaneous candidate-upload regression uses PGlite; true PostgreSQL upload concurrency remains additional work. Automated accessibility checks do not establish complete WCAG conformance or manual screen-reader usability.

## Production observations

- Vercel deployment dpl_AesvFsjqEpAkx4wtLkEWdr2H4eQf was READY on source 9039bb5.
- GET https://offertrust-dinubihar.vercel.app/api/health returned HTTP 200 with status ok.
- GEMINI_API_KEY was present as a Sensitive Production variable before that redeploy. No key value was displayed or copied.
- No GEMINI_MODEL override was present in the inspected project variable list; the adapter uses its code default unless overridden elsewhere.
- These checks do not prove API-key validity, model availability, field extraction, new-user email delivery or real scanned-PDF recognition.
- Historical role-login, mobile-layout and smoke results for source 7c027ee are not a retest of the current deployment.

## Preview observation

Preview deployment dpl_Bu3efAa9rbygJWXug9s8N3zPiqw7 failed with APP_URL missing. A Preview APP_URL was subsequently configured. Only APP_URL and GEMINI_API_KEY were present for Preview at inspection; isolated database/auth/signing configuration was absent. No successful functional Preview validation is claimed.

## Reproduce automated checks

Use an isolated checkout and disposable databases, with the placeholder configuration in the [CI workflow](../.github/workflows/ci.yml).

```bash
npm ci
npm run format:check
npm run lint
npm run typecheck
npm run test:coverage
npm run test:postgres
npm run build
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

The PostgreSQL command requires POSTGRES_TEST_DATABASE_URL for the guarded offertrust_ci database. Playwright uses its disposable PGlite fixture seed. No real user identities or mailboxes are needed by CI.

## Provider acceptance still required

Use a newly generated fictional letter without an issued-code/hash mismatch that short-circuits extraction. Authenticate as a properly provisioned candidate, upload it, inspect the persisted extraction method and fields, and record whether the response is fresh or cached. A public hash lookup cannot exercise Gemini. A health check or configured key is insufficient evidence.

For OCR use a genuine image-only fictional PDF with known text; mocked Tesseract output cannot establish recognition quality. Record deployment/source, expected/observed values and fallback behavior without logging secrets or real offer data.

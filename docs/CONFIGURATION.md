# Configuration and provider readiness

Use Node 24 and the checked-in package lock. Store secrets in the selected hosting environment, never in Git, screenshots or chat. Start from [.env.example](../.env.example).

## Application configuration

| Variable                | Purpose and requirement                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| APP_URL                 | Exact canonical origin. Required; aliases redirect here and mutations enforce Origin.                                                     |
| DATABASE_URL            | Isolated PostgreSQL connection for hosting. PGlite is available for local tests.                                                          |
| DOCUMENT_ENCRYPTION_KEY | Production-required storage encryption key; retain securely for existing documents.                                                       |
| SIGNING_PRIVATE_KEY     | Production-required Ed25519 private key; archive legacy mappings before replacing it; follow [key-history steps](SIGNING-KEY-HISTORY.md). |
| CRON_SECRET             | Production-required maintenance bearer secret.                                                                                            |
| DB_POOL_MAX             | PostgreSQL pool limit; default 5.                                                                                                         |
| K_THRESHOLD             | Minimum distinct contributors; default 5, minimum accepted 3.                                                                             |

Do not generate replacement encryption/signing keys for an existing database merely to fix a deploy: existing encrypted files and signature verification depend on the original key material.

## Firebase email ownership

Client and server configuration must refer to the same Firebase project.

| Variable                         | Location                                               |
| -------------------------------- | ------------------------------------------------------ |
| NEXT_PUBLIC_FIREBASE_API_KEY     | Browser Firebase configuration.                        |
| NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN | Browser Firebase Auth domain; allowlisted by CSP.      |
| NEXT_PUBLIC_FIREBASE_PROJECT_ID  | Browser Firebase project.                              |
| FIREBASE_PROJECT_ID              | Server Admin SDK project.                              |
| FIREBASE_CLIENT_EMAIL            | Server service-account identity.                       |
| FIREBASE_PRIVATE_KEY             | Server service-account private key; treat as a secret. |

Authorize the intended app domain in Firebase. `package.json` pins `jose` to `^5.10.0` (alongside `@grpc/grpc-js`) in `package-lock.json` so `firebase-admin` / `jwks-rsa` load without `ERR_REQUIRE_ESM` on Node/Vercel. Production registration requires provider configuration; unverified users cannot gain sessions through missing-provider fallback. New provider UIDs bind to application IDs. Legacy recovery now accepts the application password plus a recent verified Google Firebase login, checks revocation/disabled status, and stores a unique provider UID binding. Custom-token sessions cannot supply this independent proof. The optional login button requires NEXT_PUBLIC_FIREBASE_RECOVERY_GOOGLE_ENABLED=true and an enabled Google provider/authorized domain in Firebase. It defaults off until that setup is validated. Non-Google recovery remains open; see [feature validation](FEATURE-VALIDATION.md). Verify delivery with an authorized mailbox.

A callback page without an action code does not certify mailbox ownership. Verified login, not registration alone, attaches unclaimed email-matching offers.

## Gemini

GEMINI_API_KEY is server-only. GEMINI_MODEL optionally selects a supported model for that key; absence uses DEFAULT_GEMINI_MODEL in the [adapter](../src/server/integrations/gemini-extractor.ts). The code default is configuration, not proof that a model is available to the account.

The key was configured as Sensitive in Production on the recorded deployment; [VALIDATION.md](VALIDATION.md) states what was actually checked. A real model run remains pending. Missing keys, timeouts, provider errors or schema-invalid output fall back to rules. Extraction labels distinguish AI from RULES, while cached AI output requires provenance context.

Uploaded PDFs can contain candidate identity and compensation and are transmitted to Google when this extraction runs. Use fictional documents for validation and make provider processing visible to users. Public hash verification does not send PDF bytes to Gemini.

## Preview isolation

Preview is a separate hosting target, even when built from main; no extra Git branch is required. It needs its own APP_URL, database, encryption/signing material and properly provisioned test identities. Do not copy a live database or production private keys into Preview.

The recorded Preview has only APP_URL and GEMINI_API_KEY. That is insufficient for the full authenticated portal. Preview builds run with NODE_ENV=production and therefore require the production-required variables too. Migrate the isolated database deliberately; automatic migrations are gated to Vercel Production unless RUN_MIGRATIONS is explicitly set.

## Fictional demo data

Use [DEMO.md](DEMO.md) for the guarded disposable E2E database and evaluator walkthroughs. `SEED_PASSWORD` and `SMOKE_PASSWORD` are operator variables for seeding/smoke runs; `NEXT_PUBLIC_DEMO_PASSWORD` optionally overrides the evaluator demo launchpad password on `/` and `/login` (defaults to `Demo@12345!`). Never reuse demo credentials for real user accounts.

## Fictional extraction probes

Run `npm run validate:ocr` to generate an image-only fictional PDF, assert it has no native text, and recognize its known company/amount with real Tesseract. It writes no fixture to the repository and uses the OS temporary directory for language caching.

`npm run validate:gemini` generates a fictional native PDF and checks real extracted role/CTC if GEMINI_API_KEY is securely available to that operator process. It prints only bounded status/model metadata, never the key or raw provider errors. A Sensitive Vercel key is not automatically available to a local process. Do not paste it into chat or copy production data for this probe.

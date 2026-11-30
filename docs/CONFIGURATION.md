# Configuration and provider readiness

Use Node 24 and the checked-in package lock. Store secrets in the selected hosting environment, never in Git, screenshots or chat. Start from [.env.example](../.env.example).

## Application configuration

| Variable                | Purpose and requirement                                                               |
| ----------------------- | ------------------------------------------------------------------------------------- |
| APP_URL                 | Exact canonical origin. Required; aliases redirect here and mutations enforce Origin. |
| DATABASE_URL            | Isolated PostgreSQL connection for hosting. PGlite is available for local tests.      |
| DOCUMENT_ENCRYPTION_KEY | Production-required storage encryption key; retain securely for existing documents.   |
| SIGNING_PRIVATE_KEY     | Production-required Ed25519 private key; changing it needs a key-history migration.   |
| CRON_SECRET             | Production-required maintenance bearer secret.                                        |
| DB_POOL_MAX             | PostgreSQL pool limit; default 5.                                                     |
| K_THRESHOLD             | Minimum distinct contributors; default 5, minimum accepted 3.                         |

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

Authorize the intended app domain in Firebase. Production registration requires provider configuration; unverified users cannot gain sessions through missing-provider fallback. New provider UIDs bind to application IDs. Older unrelated UIDs require owner-verified recovery; see [release notes](RELEASE-HARDENING.md). Verify delivery with an authorized mailbox.

A callback page without an action code does not certify mailbox ownership. Verified login, not registration alone, attaches unclaimed email-matching offers.

## Gemini

GEMINI_API_KEY is server-only. GEMINI_MODEL optionally selects a supported model for that key; absence uses DEFAULT_GEMINI_MODEL in the [adapter](../src/server/integrations/gemini-extractor.ts). The code default is configuration, not proof that a model is available to the account.

The key was configured as Sensitive in Production on the recorded deployment; [VALIDATION.md](VALIDATION.md) states what was actually checked. A real model run remains pending. Missing keys, timeouts, provider errors or schema-invalid output fall back to rules. Extraction labels distinguish AI from RULES, while cached AI output requires provenance context.

Uploaded PDFs can contain candidate identity and compensation and are transmitted to Google when this extraction runs. Use fictional documents for validation and make provider processing visible to users. Public hash verification does not send PDF bytes to Gemini.

## Preview isolation

Preview is a separate hosting target, even when built from main; no extra Git branch is required. It needs its own APP_URL, database, encryption/signing material and properly provisioned test identities. Do not copy a live database or production private keys into Preview.

The recorded Preview has only APP_URL and GEMINI_API_KEY. That is insufficient for the full authenticated portal. Preview builds run with NODE_ENV=production and therefore require the production-required variables too. Migrate the isolated database deliberately; automatic migrations are gated to Vercel Production unless RUN_MIGRATIONS is explicitly set.

## Fictional demo data

Use [DEMO.md](DEMO.md) for the guarded disposable E2E database. SEED_PASSWORD and SMOKE_PASSWORD are operator variables for synthetic fixtures, not published live credentials. Never seed/reset the live service to make a demo or check pass.

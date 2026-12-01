# Trust and activation release

This change fixes Firebase CSP connections, canonical navigation, credential-bound
verification resend, honest callback states, provider UID binding, verified-only
pre-registration offer claiming, opt-in discovery, concurrent upload receipts,
public integrity/restriction statuses, bounded PDF extraction and PDF rasterization
before OCR. Upload results now identify rules versus AI extraction. The production
dependency chain overrides `@grpc/grpc-js` and pins `jose` to `^5.10.0` (with a
regenerated lockfile) so `firebase-admin` / `jwks-rsa` load without `ERR_REQUIRE_ESM`.
The redesigned `/` homepage and `/login` expose one-click synthetic demo logins (`Demo@12345!`)
across all five evaluator roles.

## Migration and deployment

Migration 0004 resets implicit discovery to false. Candidates must make a new,
explicit choice in Settings; existing grants for compensation are preserved.
Apply migrations through the normal migration command before deploying the exact
reviewed commit. Never seed or reset the live database to validate this release.

Migrations 0005 and 0006 add nullable analysis_report and unique nullable firebase_uid fields. Existing documents/accounts are preserved. New reports are not backfilled automatically.

Legacy Firebase recovery is implemented for accounts that can supply their application password plus a recent independent verified Google login. It checks token revocation, provider, age and disabled state, then records a unique binding and audit event without issuing an app session. Custom-token sessions are rejected as recovery proof. The Google recovery UI defaults off pending provider/domain configuration and hosted validation. Other providers remain an open recovery limitation; never delete users or mark all real accounts verified.

The disposable E2E seed marks only its guarded local database's fictional fixtures
verified. For a judge demo, provision an isolated deployment/database with controlled
fixture identities. The production login gate remains enforced.

Set the canonical HTTPS APP_URL for production and a deployment-specific APP_URL
for preview. Navigation aliases redirect to it; cross-origin mutations stay denied.
Firebase client/server configuration must refer to the same project. Configure the
Firebase authorized domain and verify actual delivery using an authorized test
mailbox. The application never reports verification merely because a callback URL
was opened.

## Provider limitations

GEMINI_API_KEY and a currently supported GEMINI_MODEL must be configured server-side
before claiming live AI behavior. No provider key was invented or provisioned here.
Rules-only fallback is identified in upload results. OCR uses bounded rasterization,
local canvas and Tesseract; its language resources and worker packaging need staging
verification in the target deployment. Parsing/resource caps are defense in depth,
not a full untrusted-PDF process sandbox.

Private source-quote reports, deterministic compensation reconciliation and candidate-local near-duplicate screening are implemented. EML intake/reviewer integration, broader matching/parsing, production key-rotation rehearsal and independent holdout benchmark validation remain follow-up work. Versioned key history and a small fictional development corpus are implemented; see SIGNING-KEY-HISTORY.md and benchmarks/README.md. The email parser helper alone is not an implemented email-evidence product.
Do not claim those features or a guaranteed hackathon score.

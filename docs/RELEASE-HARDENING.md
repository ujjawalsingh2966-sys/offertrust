# Trust and activation release

This change fixes Firebase CSP connections, canonical navigation, credential-bound
verification resend, honest callback states, provider UID binding, verified-only
pre-registration offer claiming, opt-in discovery, concurrent upload receipts,
public integrity/restriction statuses, bounded PDF extraction and PDF rasterization
before OCR. Upload results now identify rules versus AI extraction. The production
dependency chain overrides gRPC to a compatible patched release.

## Migration and deployment

Migration 0004 resets implicit discovery to false. Candidates must make a new,
explicit choice in Settings; existing grants for compensation are preserved.
Apply migrations through the normal migration command before deploying the exact
reviewed commit. Never seed or reset the live database to validate this release.

Existing Firebase users created by the old email-only helper can have UIDs that
differ from PostgreSQL user IDs. Those identities require an owner-verified
reconciliation before using the new resend/synchronization flow. Do not delete
users, mint tokens for arbitrary email addresses or mark all real users verified.
This is a release blocker requiring a staged identity migration for affected users.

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

EML intake/reviewer integration, compensation source-quote reports, richer near-
duplicate checks, key rotation and independent benchmark publication remain follow-up
work. The email parser helper alone is not an implemented email-evidence product.
Do not claim those features or a guaranteed hackathon score.

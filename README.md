# OfferTrust Portal

> Signed offer letters, candidate-controlled sharing, and evidence-led recruitment fraud review.

[![CI](https://github.com/ujjawalsingh2966-sys/offertrust/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ujjawalsingh2966-sys/offertrust/actions/workflows/ci.yml?query=branch%3Amain)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)](docs/VALIDATION.md)
[![Build](https://img.shields.io/badge/build-CI_checked-brightgreen)](docs/VALIDATION.md)
[![Tests](https://img.shields.io/badge/tests-CI_checked-brightgreen)](docs/VALIDATION.md)
[![Browser](https://img.shields.io/badge/browser-Playwright-2EAD33?logo=playwright)](docs/VALIDATION.md)
[![Coverage](https://img.shields.io/badge/server_coverage-measured-brightgreen)](docs/VALIDATION.md)
[![Dependencies](https://img.shields.io/badge/dependencies-production_audit-blue)](docs/VALIDATION.md)
[![Accessibility](https://img.shields.io/badge/accessibility-axe_checks-blue)](docs/VALIDATION.md)
[![Signing](https://img.shields.io/badge/signatures-Ed25519-blue)](docs/SECURITY.md)
[![Storage](https://img.shields.io/badge/storage-AES--256--GCM-blue)](docs/SECURITY.md)
[![Consent](https://img.shields.io/badge/consent-revocable-blue)](docs/EVALUATION.md)
[![AI](https://img.shields.io/badge/AI-advisory_only-blue)](docs/CONFIGURATION.md)
[![Key history](https://img.shields.io/badge/signing_key_history-versioned-blue)](docs/SIGNING-KEY-HISTORY.md)
[![Fictional corpus](https://img.shields.io/badge/fictional_corpus-recorded-blue)](docs/benchmarks/README.md)

**[Live app](https://offertrust-dinubihar.vercel.app) · [Reviewer guide](docs/EVALUATION.md) · [Validation evidence](docs/VALIDATION.md) · [Demo walkthrough](docs/DEMO.md)**

Static badges describe capabilities or recorded CI checks. The CI badge tracks current main; dated results and their scope are in the validation report.

OfferTrust is a web portal that lets students, companies and placement offices tell genuine job offers from fake ones. Companies issue digitally signed offer letters. Candidates upload letters they received, and the portal checks them against the issuer's record and against fraud signals. Anyone can verify a letter by its offer code or the PDF's SHA-256 hash, without uploading the file. HR staff can read another employer's offer details only after the candidate grants consent, and every grant is logged. Fraud reports go through investigation, a public blacklist and an appeal process, and every business action lands in a tamper-evident audit chain. When configured, Gemini helps extract fields from letters; deterministic checks and authorized human reviewers determine the workflow outcome. Live model extraction still requires a recorded provider run. Private evidence reports now show source quotes/pages where located, compensation reconciliation, candidate-owned issuer comparisons and extraction provenance.

## Start here

| Reader                 | Best starting point                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Hackathon reviewer     | [Requirement evidence and acceptance journey](docs/EVALUATION.md)                                                    |
| Candidate or recruiter | [Fictional demo accounts and expected outcomes](docs/DEMO.md)                                                        |
| Engineer               | [Architecture](#architecture), [API reference](#api-reference), and [local setup](#run-locally)                      |
| Operator               | [Configuration](docs/CONFIGURATION.md), [deployment](docs/DEPLOY.md), and [release notes](docs/RELEASE-HARDENING.md) |
| Security reviewer      | [Trust boundaries and control evidence](docs/SECURITY.md)                                                            |

## Who this helps

| Person                | Problem                                                    | Working journey                                                                        |
| --------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Candidate             | Authenticity and salary privacy                            | Upload a letter, track review/lifecycle, choose fields to share, revoke access.        |
| HR and company admin  | Unreliable counter-offers and issuer records               | Approve membership, issue a signed PDF, review assigned uploads, request consent.      |
| Placement coordinator | Institution-level visibility without raw salary disclosure | Read scoped aggregates with small-cohort suppression.                                  |
| Platform admin        | Fraud decisions need reasons and appeal rights             | Review evidence, record decisions, handle independent appeals, verify audit integrity. |

## Capability status

Core workflows have automated evidence; hosted-provider checks have separate prerequisites.

| Capability                                                | Status                                              | Evidence or remaining check                                                                               |
| --------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| PDF issuance, exact-file verification and offer lifecycle | Implemented; automated checks recorded              | [Reviewer guide](docs/EVALUATION.md)                                                                      |
| Field-level compensation consent and revocation           | Implemented; automated checks recorded              | [Security controls](docs/SECURITY.md)                                                                     |
| Candidate discoverability                                 | Explicit opt-in; default private                    | [Consent boundaries](docs/SECURITY.md)                                                                    |
| Fraud, restrictions, appeals and audit                    | Implemented; automated checks recorded              | [Acceptance journey](docs/EVALUATION.md)                                                                  |
| Firebase activation and recovery                          | `firebase-admin` (`jose` v5 pin), client & recovery | Delivery and Google recovery require configured provider & domain; [configuration](docs/CONFIGURATION.md) |
| Gemini extraction                                         | Adapter implemented; Production key configured      | Live extraction not yet demonstrated; [configuration](docs/CONFIGURATION.md)                              |
| Scanned-PDF OCR                                           | Real local image-only fixture recognized            | Hosted worker/language-resource verification pending                                                      |
| Evidence quotes, compensation checks, near-duplicates     | Implemented with bounded candidate-local similarity | [Feature details and limits](docs/FEATURE-VALIDATION.md)                                                  |
| Public UX & evaluator demo launchpad                      | Redesigned `/` & `/verify`; role quick-login UI     | Playwright and axe-checked; live roles sign in via [demo guide](docs/DEMO.md)                             |

## Contents

- [Live demo](#live-demo)
- [What makes this different](#what-makes-this-different)
- [Problem statement coverage](#problem-statement-coverage)
- [Architecture](#architecture)
- [Security](#security)
- [Efficiency notes](#efficiency-notes)
- [Accessibility](#accessibility)
- [AI usage disclosure](#ai-usage-disclosure)
- [Testing](#testing)
- [Demo script](#demo-script)
- [API reference](#api-reference)
- [Environment variables](#environment-variables)
- [Run locally](#run-locally)
- [Known limitations and shortcuts](#known-limitations-and-shortcuts)

## Live demo

Live URL: [https://offertrust-dinubihar.vercel.app](https://offertrust-dinubihar.vercel.app)

Current Ed25519 public key: `GET /api/public-key` on the live URL; historical public keys/status are at `/api/public-keys`. [Rotation semantics](docs/SIGNING-KEY-HISTORY.md) and [fictional corpus results](docs/benchmarks/README.md) are reproducible from source. Demo accounts and steps are in [Demo script](#demo-script) and [the demo guide](docs/DEMO.md). Public verification works without login; role journeys require correctly provisioned, verified identities. Use a disposable local demo database for fictional fixtures.

## What makes this different

- **Two-direction verification.** Companies prove what they issued (signed, hashed, coded letters). Candidates prove what they received (upload, compare with the issuer record, risk signals). Both meet in one record.
- **The letter never has to leave your machine to be checked.** The public verify page hashes the file in the browser (`crypto.subtle`) and sends only the hash.
- **Consent-gated employer visibility.** HR asks, the candidate decides, grants expire and can be revoked, and the candidate sees an access log.
- **AI that cannot decide.** Gemini output is advisory. The deterministic rule extractor and risk analyzer produce the same kind of result when Gemini is off, slow or wrong.
- **Tamper-evident audit trail.** Audit events form a hash chain, a database trigger rejects updates and deletes, and an admin action recomputes the chain.
- **Privacy-preserving market view.** The transparency dashboard and the candidate comparison suppress groups smaller than a k-anonymity threshold (`K_THRESHOLD`).
- **Fraud handling with due process.** Reports, investigation notes, blacklist entries, an "Under appeal" label and appeals, each with a recorded reason.

## Problem statement coverage

Every checklist item maps to requirement numbers (see `.kiro/specs/offertrust-portal/requirements.md`), implementing files and tests. Documentation checks enforce the table IDs and file paths; linked behavioral tests provide the actual workflow evidence. The [reviewer guide](docs/EVALUATION.md) adds observable acceptance steps and current limitations.

<!-- COVERAGE:START -->

| ID  | Checklist item                                                      | Requirements                   | Implementation                                                                                                                                                                                                                                         | Tests                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Students view verified offers from participating companies          | 14, 19, 35                     | `src/server/services/offers.ts`<br>`src/app/api/offers/route.ts`<br>`src/app/(app)/candidate/page.tsx`<br>`src/app/(public)/transparency/page.tsx`                                                                                                     | `tests/integration/offers.test.ts`<br>`tests/integration/transparency.test.ts`                                                                                                        |
| E2  | HR checks for another offer, with consent                           | 24, 25, 26, 27                 | `src/server/services/consent.ts`<br>`src/server/domain/consent.ts`<br>`src/app/api/hr/other-offer-check/route.ts`<br>`src/app/(app)/hr/check/page.tsx`                                                                                                 | `tests/integration/consent.test.ts`<br>`tests/unit/consent.test.ts`<br>`tests/security/consent-negative.test.ts`                                                                      |
| E3  | Companies keep authentic records of issued offers                   | 9, 10, 11                      | `src/server/services/offers.ts`<br>`src/server/security/signing.ts`<br>`src/server/integrations/letter-pdf.ts`<br>`src/app/(app)/hr/issue/page.tsx`                                                                                                    | `tests/integration/offers.test.ts`<br>`tests/unit/signing.test.ts`<br>`tests/unit/letter-pdf.test.ts`                                                                                 |
| E4  | Fake or misleading information identified and prevented             | 16, 17, 19, 22, 27, 30, 35     | `src/server/services/upload.ts`<br>`src/server/domain/risk-signals.ts`<br>`src/server/services/verify.ts`<br>`src/server/services/fraud.ts`                                                                                                            | `tests/integration/upload.test.ts`<br>`tests/unit/risk-signals.test.ts`<br>`tests/integration/public-verify.test.ts`<br>`tests/integration/fraud.test.ts`                             |
| E5  | Blacklist flags candidates, HR or companies in verified fraud       | 32, 33, 34                     | `src/server/services/blacklist.ts`<br>`src/server/services/blacklist-guard.ts`<br>`src/app/api/blacklist/route.ts`<br>`src/app/(public)/blacklist/page.tsx`                                                                                            | `tests/integration/blacklist-enforcement.test.ts`<br>`tests/security/fraud-negative.test.ts`                                                                                          |
| C1  | Registration and profile                                            | 1                              | `src/server/services/auth.ts`<br>`src/app/api/auth/register/route.ts`<br>`src/app/(public)/register/page.tsx`<br>`src/server/services/profile.ts`<br>`src/app/(app)/settings/page.tsx`                                                                 | `tests/integration/auth.test.ts`<br>`tests/security/auth-negative.test.ts`<br>`tests/integration/profile.test.ts`                                                                     |
| C2  | Upload offer letters                                                | 15                             | `src/server/services/upload.ts`<br>`src/app/api/uploads/route.ts`<br>`src/app/(app)/candidate/upload/page.tsx`                                                                                                                                         | `tests/integration/upload.test.ts`<br>`tests/security/upload-negative.test.ts`                                                                                                        |
| C3  | View verified offers (company, role, CTC, fixed, variable)          | 14                             | `src/app/(app)/candidate/page.tsx`<br>`src/app/(app)/candidate/offers/[id]/page.tsx`<br>`src/app/api/offers/[id]/route.ts`                                                                                                                             | `tests/integration/offers.test.ts`                                                                                                                                                    |
| C4  | Track status Offered, Accepted, Declined, Withdrawn, Joined         | 12                             | `src/server/domain/lifecycle.ts`<br>`src/app/api/offers/[id]/status/route.ts`                                                                                                                                                                          | `tests/unit/lifecycle.test.ts`<br>`tests/integration/offers.test.ts`                                                                                                                  |
| C5  | Control what HR can see                                             | 23, 26, 27, 28                 | `src/server/services/consent.ts`<br>`src/app/(app)/candidate/consent/page.tsx`<br>`src/app/api/consent/grants/[id]/revoke/route.ts`<br>`src/app/api/consent/access-log/route.ts`<br>`src/components/roles/profile-settings.tsx`                        | `tests/integration/consent.test.ts`<br>`tests/unit/consent.test.ts`<br>`tests/security/consent-negative.test.ts`<br>`tests/integration/profile.test.ts`                               |
| C6  | Notifications on verification or updates                            | 29                             | `src/server/services/notification.ts`<br>`src/app/api/notifications/route.ts`<br>`src/app/(app)/notifications/page.tsx`                                                                                                                                | `tests/integration/notifications.test.ts`                                                                                                                                             |
| H1  | Organization verification                                           | 2, 7, 8                        | `src/server/services/organization.ts`<br>`src/server/services/membership.ts`<br>`src/app/api/admin/orgs/[id]/verify/route.ts`<br>`src/app/(app)/admin/orgs/page.tsx`<br>`src/server/services/organization-dns.ts`                                      | `tests/integration/orgs.test.ts`<br>`tests/integration/organization-dns.test.ts`<br>`tests/unit/dns.test.ts`                                                                          |
| H2  | Issue official offer letters                                        | 9, 10                          | `src/server/services/offers.ts`<br>`src/app/api/offers/route.ts`<br>`src/app/(app)/hr/issue/page.tsx`                                                                                                                                                  | `tests/integration/offers.test.ts`<br>`tests/unit/signing.test.ts`                                                                                                                    |
| H3  | Verify candidate-submitted letters                                  | 16, 18                         | `src/server/services/verification.ts`<br>`src/app/api/review/queue/route.ts`<br>`src/app/(app)/hr/review/page.tsx`                                                                                                                                     | `tests/integration/dashboards.test.ts`<br>`tests/integration/upload.test.ts`                                                                                                          |
| H4  | Check whether a candidate holds another offer                       | 24                             | `src/app/api/hr/other-offer-check/route.ts`<br>`src/server/services/consent.ts`                                                                                                                                                                        | `tests/integration/consent.test.ts`<br>`tests/security/consent-negative.test.ts`                                                                                                      |
| H5  | View authorized compensation details                                | 27                             | `src/app/api/consent/shared/route.ts`<br>`src/server/services/consent.ts`<br>`src/app/(app)/hr/consent/page.tsx`                                                                                                                                       | `tests/integration/consent.test.ts`                                                                                                                                                   |
| H6  | Track and update offer status                                       | 11, 12                         | `src/server/domain/lifecycle.ts`<br>`src/app/api/offers/[id]/status/route.ts`<br>`src/app/(app)/hr/offers/page.tsx`                                                                                                                                    | `tests/unit/lifecycle.test.ts`<br>`tests/integration/offers.test.ts`                                                                                                                  |
| V1  | Document authenticity and issuer identity verification              | 2, 7, 10, 16, 17, 19           | `src/server/services/verify.ts`<br>`src/server/security/signing.ts`<br>`src/server/services/organization.ts`<br>`src/app/api/public/verify/route.ts`                                                                                                   | `tests/integration/public-verify.test.ts`<br>`tests/unit/signing.test.ts`<br>`tests/integration/orgs.test.ts`                                                                         |
| V2  | Unique offer ID                                                     | 9, 10, 16                      | `src/server/domain/offer-code.ts`<br>`src/server/services/ids.ts`<br>`src/server/services/offers.ts`                                                                                                                                                   | `tests/unit/offer-code.test.ts`<br>`tests/integration/offers.test.ts`                                                                                                                 |
| V3  | Duplicate offer detection                                           | 9, 15, 16                      | `src/server/domain/fingerprint.ts`<br>`src/server/services/upload.ts`<br>`src/server/db/schema/offers.ts`                                                                                                                                              | `tests/unit/fingerprint.test.ts`<br>`tests/integration/upload.test.ts`<br>`tests/integration/offers.test.ts`                                                                          |
| V4  | Statuses Verified, Pending Verification, Rejected, Expired          | 13, 16, 18                     | `src/server/services/offers.ts`<br>`src/server/services/verification.ts`<br>`src/components/ui/status-badge.tsx`<br>`src/server/services/maintenance.ts`                                                                                               | `tests/integration/offers.test.ts`<br>`tests/integration/upload.test.ts`<br>`tests/integration/expiry-reads.test.ts`<br>`tests/integration/maintenance.test.ts`                       |
| V5  | Digital audit trail                                                 | 12, 28, 40, 41                 | `src/server/domain/audit-chain.ts`<br>`src/server/services/audit.ts`<br>`src/server/db/sql/audit-immutable.sql.ts`<br>`scripts/audit-verify.ts`<br>`src/app/api/admin/audit/verify/route.ts`<br>`src/app/(app)/admin/audit/page.tsx`                   | `tests/unit/audit-chain.test.ts`<br>`tests/integration/audit-chain.test.ts`<br>`tests/postgres/audit.test.ts`                                                                         |
| T1  | Verified offers by company and role                                 | 35                             | `src/server/services/transparency.ts`<br>`src/app/api/transparency/route.ts`<br>`src/app/(public)/transparency/page.tsx`                                                                                                                               | `tests/integration/transparency.test.ts`                                                                                                                                              |
| T2  | Compensation comparison for candidates                              | 36                             | `src/server/services/transparency.ts`<br>`src/app/api/compare/route.ts`<br>`src/app/(app)/candidate/compare/page.tsx`                                                                                                                                  | `tests/integration/transparency.test.ts`<br>`tests/integration/dashboards.test.ts`                                                                                                    |
| T3  | Dashboard for placement coordinators and admins                     | 37, 38                         | `src/server/services/dashboards.ts`<br>`src/app/api/coordinator/dashboard/route.ts`<br>`src/app/api/admin/dashboard/route.ts`<br>`src/app/(app)/coordinator/page.tsx`<br>`src/app/(app)/admin/page.tsx`                                                | `tests/integration/dashboards.test.ts`                                                                                                                                                |
| T4  | No public exposure of confidential data                             | 19, 34, 35, 43                 | `src/server/services/verify.ts`<br>`src/server/domain/k-anonymity.ts`<br>`src/server/services/transparency.ts`                                                                                                                                         | `tests/integration/public-verify.test.ts`<br>`tests/unit/k-anonymity.test.ts`<br>`tests/integration/transparency.test.ts`                                                             |
| B1  | Report fake or misleading offers                                    | 30                             | `src/server/services/fraud.ts`<br>`src/app/api/reports/route.ts`<br>`src/app/(app)/report/page.tsx`                                                                                                                                                    | `tests/integration/fraud.test.ts`<br>`tests/security/fraud-negative.test.ts`                                                                                                          |
| B2  | Investigation and review before blacklisting                        | 31, 32                         | `src/server/services/fraud.ts`<br>`src/app/api/admin/reports/[id]/decide/route.ts`<br>`src/app/api/admin/reports/[id]/notes/route.ts`<br>`src/app/(app)/admin/reports/page.tsx`                                                                        | `tests/integration/fraud.test.ts`<br>`tests/security/fraud-negative.test.ts`                                                                                                          |
| B3  | Appeals and explanations                                            | 33                             | `src/server/services/blacklist.ts`<br>`src/app/api/appeals/route.ts`<br>`src/app/api/admin/appeals/[id]/resolve/route.ts`<br>`src/app/(app)/admin/appeals/page.tsx`                                                                                    | `tests/integration/fraud.test.ts`<br>`tests/integration/blacklist-enforcement.test.ts`                                                                                                |
| B4  | Records of decisions and reasons                                    | 31, 32, 33                     | `src/server/services/fraud.ts`<br>`src/server/services/blacklist.ts`<br>`src/server/services/audit.ts`                                                                                                                                                 | `tests/integration/fraud.test.ts`<br>`tests/integration/audit-chain.test.ts`                                                                                                          |
| X1  | Secure authentication and role-based access                         | 3, 4, 5, 6, 42, 43, 44, 46, 47 | `src/server/security/password.ts`<br>`src/server/services/session.ts`<br>`src/server/http/define-route.ts`<br>`src/proxy.ts`                                                                                                                           | `tests/unit/password.test.ts`<br>`tests/integration/session.test.ts`<br>`tests/unit/define-route.test.ts`<br>`tests/security/rbac-matrix.test.ts`<br>`tests/security/headers.test.ts` |
| X2  | Candidate, HR, company and administrator dashboards                 | 38, 39                         | `src/app/(app)/candidate/page.tsx`<br>`src/app/(app)/hr/page.tsx`<br>`src/app/(app)/company/page.tsx`<br>`src/app/(app)/admin/page.tsx`<br>`src/lib/nav.ts`                                                                                            | `tests/unit/ui-roles.test.ts`<br>`tests/integration/dashboards.test.ts`                                                                                                               |
| X3  | Secure storage of sensitive documents                               | 15, 30, 45                     | `src/server/security/crypto.ts`<br>`src/server/services/document.ts`<br>`src/app/api/documents/[id]/route.ts`                                                                                                                                          | `tests/unit/crypto.test.ts`<br>`tests/security/upload-negative.test.ts`                                                                                                               |
| X4  | Simple, user-friendly interface                                     | 39, 49, 50                     | `src/components/ui/button.tsx`<br>`src/components/ui/data-table.tsx`<br>`src/components/app-shell.tsx`<br>`src/app/(public)/page.tsx`<br>`src/app/(public)/demo-launchpad.tsx`<br>`src/app/(public)/verify/verify-view.tsx`<br>`docs/design-system.md` | `tests/unit/contrast.test.ts`<br>`tests/unit/ui-roles.test.ts`<br>`tests/e2e/a11y.spec.ts`<br>`tests/e2e/public.spec.ts`                                                              |
| AI  | Optional: AI fraud detection and salary/company extraction (Gemini) | 20, 21, 22                     | `src/server/integrations/gemini-extractor.ts`<br>`src/server/domain/rule-extractor.ts`<br>`src/server/domain/risk-signals.ts`<br>`src/server/services/upload.ts`<br>`src/server/services/extraction-cache.ts`                                          | `tests/unit/gemini-extractor.test.ts`<br>`tests/unit/rule-extractor.test.ts`<br>`tests/unit/risk-signals.test.ts`<br>`tests/integration/extraction-cache.test.ts`                     |

<!-- COVERAGE:END -->

## Architecture

```mermaid
flowchart TD
  Browser["Browser"] --> Proxy["src/proxy.ts<br/>CSP nonce, HSTS, security headers"]
  Proxy --> Pages["Pages<br/>src/app/(public), src/app/(app)"]
  Proxy --> Routes["API routes<br/>src/app/api/**/route.ts"]
  Routes --> DefineRoute["defineRoute<br/>Origin check, session, role check,<br/>zod strict schema, rate limit, error mapping"]
  DefineRoute --> Services["src/server/services<br/>business rules, authorization in queries, audit"]
  Services --> Domain["src/server/domain<br/>pure logic: lifecycle, risk signals, hash chain,<br/>k-anonymity, rate-limit policy"]
  Services --> Security["src/server/security<br/>Argon2id, AES-256-GCM, Ed25519"]
  Services --> DB[("PostgreSQL via drizzle<br/>PGlite for tests and local")]
  Services --> Integrations["src/server/integrations<br/>Gemini client, PDF text, letter PDF"]
  Integrations -. "advisory, 15 s timeout" .-> Gemini["Gemini API (optional)"]
```

Layers are one-directional: routes call services, services call domain, security and integrations, and only services touch the database.

### Verification flow (both directions)

```mermaid
flowchart LR
  subgraph Issuer["Company to candidate"]
    HR["HR issues offer"] --> Sign["Letter PDF is signed (Ed25519),<br/>gets an offer code and SHA-256 hash"]
    Sign --> Record[("Issued record")]
  end
  subgraph Candidate["Candidate to company"]
    Up["Candidate uploads PDF"] --> Extract["Extract fields<br/>Gemini if configured, else rules"]
    Extract --> Risk["Deterministic risk signals<br/>record mismatch, duplicate, blacklisted issuer,<br/>payment request, domain mismatch ..."]
    Risk --> Route["Matched to a verified organization"]
    Route --> Review["HR or admin review queue"]
    Review --> Outcome["VERIFIED or REJECTED"]
  end
  Record --> Compare{"Hash or offer code<br/>matches issued record?"}
  Up --> Compare
  Visitor["Anyone: verify page hashes the file in the browser"] --> Compare
  Compare --> Result["Status, issuer, signature validity,<br/>blacklist label; mismatch is reported"]
```

### Consent flow

```mermaid
sequenceDiagram
  participant HR
  participant API as Portal
  participant C as Candidate
  HR->>API: POST /api/consent/requests (purpose, expiry)
  API-->>C: notification
  C->>API: POST /api/consent/requests/:id/decide
  API-->>HR: notification, grant created if approved
  HR->>API: POST /api/hr/other-offer-check
  API-->>HR: result only while the grant is active and unexpired
  API->>API: access log entry and audit event
  C->>API: GET /api/consent/access-log
  C->>API: POST /api/consent/grants/:id/revoke
```

### Audit chain

```mermaid
flowchart LR
  G["genesis hash"] --> E1["event 1<br/>hash = sha256(prevHash + canonical JSON)"]
  E1 --> E2["event 2<br/>prevHash = hash of event 1"]
  E2 --> E3["event 3"]
```

Appends take a PostgreSQL advisory lock so the chain cannot fork. A database trigger (`drizzle/0001_audit_immutable.sql`) rejects updates, deletes and truncates. `POST /api/admin/audit/verify` and `npm run audit:verify` recompute the chain and report the first broken event.

## Security

Each control, the file that implements it and the test that exercises it.

<!-- SECURITY:START -->

| Control                                                                             | Implementation                                                                 | Test                                                                          |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Argon2id password hashing                                                           | `src/server/security/password.ts`                                              | `tests/unit/password.test.ts`                                                 |
| Generic login failure, per-IP and per-email lockout                                 | `src/server/services/auth.ts`<br>`src/server/domain/rate-limit.ts`             | `tests/security/auth-negative.test.ts`<br>`tests/security/rate-limit.test.ts` |
| Opaque session token stored as SHA-256, 12 hour TTL, `__Host-` cookie in production | `src/server/services/session.ts`                                               | `tests/integration/session.test.ts`                                           |
| Origin check on state-changing requests                                             | `src/server/http/define-route.ts`                                              | `tests/unit/define-route.test.ts`                                             |
| Strict request schemas, unknown keys rejected                                       | `src/server/http/define-route.ts`                                              | `tests/unit/define-route.test.ts`                                             |
| Role check on every route                                                           | `src/server/http/define-route.ts`<br>`src/server/http/current-user.ts`         | `tests/security/rbac-matrix.test.ts`<br>`tests/unit/current-user.test.ts`     |
| Database-backed fixed-window rate limiting with `Retry-After`                       | `src/server/services/rate-limiter.ts`<br>`src/server/domain/rate-limit.ts`     | `tests/integration/rate-limiter.test.ts`<br>`tests/unit/rate-limit.test.ts`   |
| Upload size and PDF validation                                                      | `src/server/services/upload.ts`<br>`src/server/integrations/pdf-text.ts`       | `tests/security/upload-negative.test.ts`<br>`tests/unit/pdf-text.test.ts`     |
| AES-256-GCM encryption of stored letters                                            | `src/server/security/crypto.ts`<br>`src/server/services/document.ts`           | `tests/unit/crypto.test.ts`                                                   |
| Ed25519 signing of issued letters                                                   | `src/server/security/signing.ts`                                               | `tests/unit/signing.test.ts`                                                  |
| CSP with per-request nonce, HSTS, frame-ancestors, nosniff                          | `src/proxy.ts`                                                                 | `tests/security/headers.test.ts`                                              |
| Environment validated at boot, secrets never echoed                                 | `src/server/env.ts`                                                            | `tests/unit/env.test.ts`                                                      |
| Consent-gated access to another employer's offer data                               | `src/server/services/consent.ts`<br>`src/server/domain/consent.ts`             | `tests/security/consent-negative.test.ts`<br>`tests/unit/consent.test.ts`     |
| Append-only audit chain (trigger and advisory lock)                                 | `src/server/db/sql/audit-immutable.sql.ts`<br>`src/server/services/audit.ts`   | `tests/integration/audit-chain.test.ts`<br>`tests/unit/audit-chain.test.ts`   |
| Blacklist enforced on offer issuing, candidate uploads, review and consent requests | `src/server/services/blacklist-guard.ts`<br>`src/server/services/blacklist.ts` | `tests/integration/blacklist-enforcement.test.ts`                             |
| Prompt-injection handling for Gemini (document treated as untrusted data)           | `src/server/integrations/gemini-extractor.ts`                                  | `tests/unit/gemini-extractor.test.ts`                                         |
| Fraud reporting limits and evidence handling                                        | `src/server/services/fraud.ts`                                                 | `tests/security/fraud-negative.test.ts`                                       |

<!-- SECURITY:END -->

Errors returned to clients carry a code and message only; unexpected failures return a correlation id and log the error name and stack frames, never the message (`src/server/http/define-route.ts`). Responses under `/api` are sent with `Cache-Control: no-store`.

## Efficiency notes

- **Indexes** on the lookup paths: offers by letter hash, terms fingerprint, candidate and organization status; consent grants by HR and candidate; notifications by user, read flag and date; session lookups (`src/server/db/schema/*.ts`).
- **Aggregates run in SQL** (`groupBy` with `count`) for the transparency dashboard and role dashboards (`src/server/services/transparency.ts`, `src/server/services/dashboards.ts`).
- **Pagination**: list endpoints validate `limit` with a maximum of 50.
- **Client-side hashing**: the public verify page computes SHA-256 in the browser, so verification sends 64 hex characters instead of a file (`src/app/(public)/verify/verify-form.tsx`).
- **Gemini is bounded**: one call per upload with an abort timeout (`src/server/integrations/gemini-extractor.ts`); on timeout or error the rules extractor result is used.
- **Request limits**: JSON bodies are capped, and PDFs are capped by `PDF_MAX_BYTES` before parsing.
- **Connection pool** size is configurable with `DB_POOL_MAX`.

## Accessibility

- A "Skip to main content" link is the first focusable element (`src/app/layout.tsx`), and the shared shell provides header, main and footer landmarks (`src/components/app-shell.tsx`, used by `src/app/(public)/layout.tsx` and `src/app/(app)/layout.tsx`).
- Status is shown with text and an icon as well as color (`src/components/ui/status-badge.tsx`).
- Results that appear asynchronously are announced through `aria-live="polite"` regions (verify form, HR check page, audit verification, form messages).
- Data tables render a caption (`src/components/ui/data-table.tsx`).
- A visible `:focus-visible` outline and a `prefers-reduced-motion` rule are defined in `src/app/globals.css`, and colour pairs are checked in `tests/unit/contrast.test.ts`.
- Browser specs run axe-core against public pages and each role's pages with the WCAG 2.0 and 2.1 A and AA rule tags (`tests/e2e/a11y.spec.ts`).
- Design tokens and decisions: `docs/design-system.md`.

## AI usage disclosure

**What is sent to Gemini.** When `GEMINI_API_KEY` is set, the PDF of a candidate-uploaded letter is sent to Gemini to extract fields (company, role, compensation, dates, emails) and note suspicious statements. That PDF contains whatever the letter contains, including the candidate's name and compensation. Nothing is sent when the key is absent. The public verify page never sends a document anywhere, only a hash. Tests inject a stub and never call the network.

**AI is advisory.** Gemini output is parsed against a strict schema and can only fill extracted fields. It cannot set a verification status. The deterministic rule extractor runs on every upload. The risk analyzer (`src/server/domain/risk-signals.ts`) evaluates the original letter text and extracted fields; it does not ask AI for a verdict. Issuer-record mismatches are decided before Gemini is called. Blacklist signals are evaluated against database records after extraction. Candidate-uploaded letters that pass the automatic checks wait in an HR or admin review queue, and only a reviewer can mark one verified.

**Fallback.** A missing key, error, timeout or schema-invalid response makes `extractWithGemini` return `null`, and the upload continues with the rules result. The method used (`AI` or `RULES`) is stored with the upload.

**Prompt injection.** The system instruction and prompt label the document as untrusted data, tell the model not to follow instructions inside it, and forbid it from outputting a status or decision. The output schema has no status field.

**How this project was built.** Kiro agents built the initial implementation, and Codex reviewed and hardened the handoff. The `ponytail` steering file (`.kiro/steering/ponytail.md`, a "smallest complete change" rule) and the `uxui-workflow` skill guided the agents. Agents wrote the code, tests and docs from a requirements, design and tasks spec in `.kiro/specs/offertrust-portal/`. A human set the requirements and reviews the result.

## Testing

Test layers live under `tests/`:

- `tests/unit`: pure domain logic, crypto, route pipeline, extractors, UI helpers (including property-based tests with fast-check).
- `tests/integration`: services against a real in-process PostgreSQL (PGlite) with the real migrations.
- `tests/security`: negative-path and RBAC matrix tests, headers, rate limits.
- `tests/e2e`: Playwright browser specs.

```bash
npm test               # unit, integration and security tests (vitest)
npm run test:coverage  # same, with coverage thresholds for src/server
npm run test:postgres  # isolated local offertrust_ci database; POSTGRES_TEST_DATABASE_URL required
npm run test:e2e       # Playwright (needs a built app; see playwright.config.ts)
npm run typecheck && npm run lint && npm run format:check
```

CI runs formatting, lint, type-check, tests with coverage, a production build, real PostgreSQL concurrency checks, the browser/axe job and a dependency audit on every push and pull request: [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Dated test counts, scoped coverage, run links and production observations are recorded in [Validation evidence](docs/VALIDATION.md).

## Demo script

The homepage (`/`) includes an **Evaluator demo launchpad** (`src/app/(public)/demo-launchpad.tsx`) for direct one-click sign-in across all five roles, and `/login` provides matching quick-fill buttons (`src/app/(public)/login/login-form.tsx`). Accounts are created by `npm run seed` and listed with full steps in [`docs/DEMO.md`](docs/DEMO.md). Both local fixtures and the synthetic evaluator accounts (`*.example`, `*.demo`) on the live demo deployment use password `Demo@12345!` (never reuse demo passwords on non-demo production accounts).

| Role                                         | Account                              |
| -------------------------------------------- | ------------------------------------ |
| Platform admin                               | `admin@offertrust.demo`              |
| Platform admin (second)                      | `admin2@offertrust.demo`             |
| Placement coordinator                        | `coordinator@demo-institute.example` |
| Company admin (Acme)                         | `companyadmin@acme.example`          |
| HR (Acme)                                    | `hr@acme.example`                    |
| HR (Globex)                                  | `hr@globex.example`                  |
| Candidate                                    | `asha@students.example`              |
| Candidate                                    | `ravi@students.example`              |
| HR at a blacklisted organization (QuickHire) | `recruiter@quickhire.example`        |

Sample letters in `fixtures/` (regenerate with `npx tsx scripts/make-samples.ts`):

| File                    | What it is                                                                            | Expected result                                         |
| ----------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `fixtures/genuine.pdf`  | Seeded as an issued Acme offer to asha (code `OT-2025-7K3M-Q9XA`)                     | Verified with a valid signature                         |
| `fixtures/tampered.pdf` | The genuine letter with altered amounts but the same offer code                       | Not verified: the hash differs from the issued record   |
| `fixtures/scam.pdf`     | A scam letter with a free email domain, a security-deposit demand and an unknown code | Rejected with risk signals when uploaded as a candidate |

Suggested walk-through (the full script is in `docs/DEMO.md`):

1. Open `/` to launch any of the five demo workspaces directly from the **Evaluator demo launchpad**, or open `/verify` (or `/verify/OT-2025-7K3M-Q9XA`) without signing in and test with **Fill sample OT-2025-7K3M-Q9XA** or `fixtures/genuine.pdf` / `fixtures/tampered.pdf`.
2. Sign in as `asha@students.example`, open `/candidate/upload` and upload `fixtures/scam.pdf`. Read the rejection reasons. Then open `/candidate/consent` and answer the pending request.
3. Sign in as `hr@acme.example`. Issue an offer at `/hr/issue`, review the pending upload at `/hr/review`, and request consent at `/hr/consent`.
4. Sign in as `companyadmin@acme.example` and approve `newhr@acme.example` at `/company/members`.
5. Sign in as `admin@offertrust.demo`. Review organization applications, fraud reports and the open appeal (resolve it as `admin2@offertrust.demo`), then run the audit chain verification.
6. Visit `/blacklist` and `/transparency` without signing in.

`docs/DEMO.md` lists every seeded account, including the candidates and organizations not shown above.

## API reference

Generated from `src/app/api/**/route.ts` by `npm run docs:api` (`scripts/gen-api-table.ts`). `tests/unit/readme-api-sync.test.ts` fails if this table and the route files differ. State-changing requests need a same-origin `Origin` header and a session cookie unless the route is `PUBLIC`.

<!-- API:START -->

| Method | Path                               | Roles                                        | Purpose                                                                       |
| ------ | ---------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------- |
| POST   | `/api/admin/appeals/:id/resolve`   | PLATFORM_ADMIN                               | Resolve an appeal                                                             |
| POST   | `/api/admin/audit/verify`          | PLATFORM_ADMIN                               | Recompute and verify the audit hash chain                                     |
| POST   | `/api/admin/blacklist`             | PLATFORM_ADMIN                               | Create a blacklist entry                                                      |
| POST   | `/api/admin/coordinators`          | PLATFORM_ADMIN                               | Create a placement coordinator                                                |
| GET    | `/api/admin/dashboard`             | PLATFORM_ADMIN                               | Platform-wide statistics                                                      |
| GET    | `/api/admin/orgs`                  | PLATFORM_ADMIN                               | Organizations awaiting or past verification                                   |
| POST   | `/api/admin/orgs/:id/check-dns`    | PLATFORM_ADMIN                               | Check advisory DNS TXT ownership proof                                        |
| POST   | `/api/admin/orgs/:id/reject`       | PLATFORM_ADMIN                               | Reject an organization                                                        |
| POST   | `/api/admin/orgs/:id/verify`       | PLATFORM_ADMIN                               | Verify an organization                                                        |
| GET    | `/api/admin/reports`               | PLATFORM_ADMIN                               | Fraud reports queue                                                           |
| POST   | `/api/admin/reports/:id/assign`    | PLATFORM_ADMIN                               | Assign a report to an admin                                                   |
| POST   | `/api/admin/reports/:id/decide`    | PLATFORM_ADMIN                               | Decide a report; may create a blacklist entry                                 |
| GET    | `/api/admin/reports/:id/evidence`  | PLATFORM_ADMIN                               | Download report evidence                                                      |
| POST   | `/api/admin/reports/:id/notes`     | PLATFORM_ADMIN                               | Add an investigation note                                                     |
| POST   | `/api/admin/review/:id/reassign`   | PLATFORM_ADMIN                               | Reassign an upload to a verified organization                                 |
| GET    | `/api/admin/review/queue`          | PLATFORM_ADMIN                               | Admin queue of unrouted uploads                                               |
| GET    | `/api/admin/users`                 | PLATFORM_ADMIN                               | List users (limit max 50)                                                     |
| POST   | `/api/admin/users/:id/reactivate`  | PLATFORM_ADMIN                               | Reactivate a user                                                             |
| POST   | `/api/admin/users/:id/suspend`     | PLATFORM_ADMIN                               | Suspend a user and end their sessions                                         |
| POST   | `/api/appeals`                     | ANY_AUTHENTICATED                            | Appeal a blacklist entry                                                      |
| GET    | `/api/appeals/mine`                | ANY_AUTHENTICATED                            | Appeals filed by the caller                                                   |
| POST   | `/api/auth/login`                  | PUBLIC                                       | Log in, set the session cookie                                                |
| POST   | `/api/auth/logout`                 | ANY_AUTHENTICATED                            | Destroy the session                                                           |
| GET    | `/api/auth/me`                     | ANY_AUTHENTICATED                            | Current user                                                                  |
| POST   | `/api/auth/recover-identity`       | PUBLIC                                       | Recover legacy identity with app credentials and fresh verified Google proof  |
| POST   | `/api/auth/register`               | PUBLIC                                       | Register as candidate, company admin or HR (HR joins a verified organization) |
| POST   | `/api/auth/resend-verification`    | PUBLIC                                       | Credential-bound, rate-limited verification recovery                          |
| POST   | `/api/auth/verify-email`           | PUBLIC                                       | Verify user email using a Firebase ID token                                   |
| GET    | `/api/blacklist`                   | PUBLIC                                       | Public blacklist of enforced entries (appeal label shown)                     |
| GET    | `/api/compare`                     | CANDIDATE                                    | Candidate's own offers next to aggregated peer data (k-anonymity suppressed)  |
| GET    | `/api/consent/access-log`          | CANDIDATE                                    | Candidate's log of who accessed what                                          |
| POST   | `/api/consent/grants/:id/revoke`   | CANDIDATE                                    | Candidate revokes a grant                                                     |
| GET    | `/api/consent/requests`            | HR, CANDIDATE                                | List consent requests                                                         |
| POST   | `/api/consent/requests`            | HR                                           | HR requests access to a candidate's offer data                                |
| POST   | `/api/consent/requests/:id/decide` | CANDIDATE                                    | Candidate approves or denies a request                                        |
| GET    | `/api/consent/shared`              | HR                                           | Data HR may see under active grants                                           |
| GET    | `/api/coordinator/dashboard`       | PLACEMENT_COORDINATOR                        | Placement statistics for the coordinator's institution                        |
| GET    | `/api/cron/maintenance`            | CRON                                         | Bearer CRON_SECRET only: expire offers and purge stale operational records    |
| GET    | `/api/documents/:id`               | ANY_AUTHENTICATED                            | Download a stored letter (decrypted, authorized callers only)                 |
| GET    | `/api/health`                      | PUBLIC                                       | App and database availability only                                            |
| POST   | `/api/hr/other-offer-check`        | HR                                           | Ask whether a candidate holds another offer (needs consent)                   |
| GET    | `/api/institutions`                | PUBLIC                                       | Institutions for the registration form                                        |
| PATCH  | `/api/me`                          | ANY_AUTHENTICATED                            | Update own profile and candidate discoverability                              |
| GET    | `/api/notifications`               | ANY_AUTHENTICATED                            | List notifications (limit max 50)                                             |
| POST   | `/api/notifications/:id/read`      | ANY_AUTHENTICATED                            | Mark one notification read                                                    |
| POST   | `/api/notifications/read-all`      | ANY_AUTHENTICATED                            | Mark all notifications read                                                   |
| GET    | `/api/notifications/unread-count`  | ANY_AUTHENTICATED                            | Unread notification count                                                     |
| GET    | `/api/offers`                      | CANDIDATE, HR, COMPANY_ADMIN, PLATFORM_ADMIN | List offers visible to the caller (limit max 50)                              |
| POST   | `/api/offers`                      | HR                                           | Issue and sign an offer letter                                                |
| GET    | `/api/offers/:id`                  | CANDIDATE, HR, COMPANY_ADMIN, PLATFORM_ADMIN | Offer detail with status history                                              |
| POST   | `/api/offers/:id/status`           | CANDIDATE, HR                                | Change lifecycle status (allowed transitions only)                            |
| GET    | `/api/org/members`                 | COMPANY_ADMIN                                | Organization membership requests and members                                  |
| POST   | `/api/org/members/:id/approve`     | COMPANY_ADMIN                                | Approve an HR member                                                          |
| POST   | `/api/org/members/:id/revoke`      | COMPANY_ADMIN                                | Revoke an HR member                                                           |
| GET    | `/api/orgs/verified`               | PUBLIC                                       | Verified organizations (names only)                                           |
| GET    | `/api/public-key`                  | PUBLIC                                       | Ed25519 public key for offline signature checks                               |
| GET    | `/api/public-keys`                 | PUBLIC                                       | Public key history and status; optional key ID lookup                         |
| POST   | `/api/public/verify`               | PUBLIC                                       | Verify a letter by SHA-256 hash and/or offer code                             |
| POST   | `/api/reports`                     | ANY_AUTHENTICATED                            | Report a suspicious offer or party                                            |
| GET    | `/api/reports/mine`                | ANY_AUTHENTICATED                            | Reports filed by the caller                                                   |
| POST   | `/api/review/:id/reject`           | HR, PLATFORM_ADMIN                           | Reject an upload with a reason                                                |
| POST   | `/api/review/:id/verify`           | HR                                           | Confirm the fields and mark an upload verified                                |
| GET    | `/api/review/queue`                | HR                                           | HR queue of candidate-uploaded letters for the organization                   |
| GET    | `/api/transparency`                | PUBLIC                                       | Aggregated verified-offer statistics, k-anonymity suppressed                  |
| POST   | `/api/uploads`                     | CANDIDATE                                    | Upload a letter PDF for analysis and verification                             |

<!-- API:END -->

## Environment variables

Names only. Placeholders and notes are in `.env.example`; validation is in `src/server/env.ts`. Never commit real values.

| Variable                    | Purpose                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| `APP_URL`                   | Public origin of the app; used for the Origin check                                         |
| `NODE_ENV`                  | `development`, `test` or `production`; production requires the three secrets below          |
| `DATABASE_URL`              | `postgres://` or `postgresql://` connection string, or `pglite://memory` / `pglite://<dir>` |
| `DB_POOL_MAX`               | Maximum PostgreSQL connections (default 5)                                                  |
| `DOCUMENT_ENCRYPTION_KEY`   | 32-byte key (base64 or hex) for AES-256-GCM encryption of stored letters                    |
| `SIGNING_PRIVATE_KEY`       | Ed25519 private key (base64 PKCS8 DER) for signing issued letters                           |
| `CRON_SECRET`               | Bearer secret for the scheduled maintenance route; required in production                   |
| `K_THRESHOLD`               | k-anonymity threshold, integer of at least 3 (default 5)                                    |
| `GEMINI_API_KEY`            | Optional. Enables Gemini extraction; without it the rules extractor is used                 |
| `GEMINI_MODEL`              | Optional. Overrides the default Gemini model                                                |
| `SEED_PASSWORD`             | Password for every seeded demo account; required when seeding in production                 |
| `NEXT_PUBLIC_DEMO_PASSWORD` | Optional. Overrides the default `Demo@12345!` password shown in the evaluator launchpad     |
| `SMOKE_PASSWORD`            | Password used by `npm run smoke -- <url>` to log in as a seeded account                     |
| `BOOTSTRAP_ADMIN_EMAILS`    | Comma-separated emails for `npm run bootstrap:admin`                                        |
| `BOOTSTRAP_ADMIN_PASSWORD`  | Password for the bootstrapped admins                                                        |

Firebase client and Admin SDK variables, preview isolation and provider validation are documented in [Configuration](docs/CONFIGURATION.md). Generate keys with `npx tsx scripts/gen-keys.ts`.

## Run locally

```bash
npm ci
cp .env.example .env        # on Windows PowerShell: Copy-Item .env.example .env
# optional: set DATABASE_URL=pglite://.data/dev to run without a PostgreSQL server
npm run migrate
npm run seed
npm run dev                 # http://localhost:3000
```

Use Node 24 (the same major version as CI). `npm run seed` uses the demo password `Demo@12345!` unless `SEED_PASSWORD` is set.

## Deployment

Hosting, database, migrations and the post-deploy smoke check are described in [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Operational behavior

- Candidate profile and discoverability are editable at /settings; role, identity and organization membership remain protected.
- Admin DNS checks resolve the exact organization TXT proof with a bounded timeout; the result advises the admin rather than granting verification automatically.
- Public verification accepts an offer code, a locally computed PDF hash, or both. Code-only results describe the registered record; only a matching file hash verifies that PDF.
- Expiry refreshes on offer, public verification, consent and aggregate reads. The daily authenticated maintenance job also expires offers and purges expired sessions, stale rate counters and extraction cache entries.
- Successful schema-validated AI extraction is cached by document hash and model for a day. The cache may contain extracted personal and compensation data; it is server-only and periodically purged. AI never sets verification status.
- The admin audit screen lists bounded, paginated event summaries and verifies the chain against an atomically maintained `audit_head` checkpoint (catching both middle tampering and tail truncation).
- Aggregate compensation statistics on `/transparency`, `/candidate/compare` and `/coordinator` enforce `K_THRESHOLD` distinct registered candidates and include at most one latest verified offer per contributor.
- The PostgreSQL suite uses separate connections to test lock contention, atomic rollback, `audit_head` consistency and immutable audit triggers. PGlite remains the default for isolated service tests.

## Known limitations and shortcuts

- **Email verification:** Firebase configuration is required for production registration. Delivery, legacy UID reconciliation and domain setup need staging validation; see `docs/RELEASE-HARDENING.md`.
- **OCR:** scanned PDFs are rasterized with bounded dimensions/pages before Tesseract. Worker packaging and language resources require deployment validation; failures fall back to manual review.
- **Public verification knows only portal letters.** A letter that was neither issued through the portal nor uploaded and reviewed returns "not found".
- **`/api/transparency` is not cached.** Every `/api` response is sent `no-store`.
- **Notifications are pull-based.** Pages read them on load; there is no push channel and no email.
- **Single UI direction.** The "three directions, three variations" design exploration was skipped to meet the deadline; see `docs/design-system.md`.
- **Verified ownership before claiming.** Registration alone does not claim earlier issued offers. After email ownership is verified, login attaches unclaimed records matching the verified account email; legacy Firebase UID mismatches still need safe recovery.
- **Property testing scope.** Generated property checks cover encryption, Ed25519 signatures, Indian rupee formatting/parsing, risk determinism and AI signal preservation, canonical audit serialization, lifecycle transitions, consent projection and immediate revocation, k-anonymity and latest-per-contributor selection, rate limiting, and audit concurrency; the PDF round-trip property runs a bounded generated sample.

Release notes and remaining integration limitations: [Trust and activation release](docs/RELEASE-HARDENING.md).

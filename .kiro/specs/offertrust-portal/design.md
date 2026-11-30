# Design Document

## Overview

OfferTrust is a Next.js 16 / TypeScript web portal that verifies recruitment offers in two directions: HR professionals of verified organizations issue signed official letters through the portal, and candidates upload letters they received elsewhere for automated and human verification. The portal routes uploads through deterministic fraud signals and hash/code matching before any human review, enforces candidate consent inside the data query that serves compensation data to HR, investigates fraud reports before blacklisting anyone, and writes every security-relevant action to a tamper-evident, hash-chained audit log. Public pages (`/verify`, `/blacklist`, `/transparency`) expose only verification outcomes and k-anonymous aggregates.

This design targets a single Next.js application deployed to Vercel, backed by Neon Postgres in production and PGlite for tests/local dev, built in roughly 13 one-hour implementation tasks. It follows the project's steering (`ponytail.md`): no UI or state library, native HTML controls, Postgres features (triggers, advisory locks, `CHECK` constraints, partial unique indexes) instead of application-level workarounds, and no code beyond what the 55 requirements call for.

Every section below cites the requirement numbers it implements so the task-breakdown phase can trace each task back to `requirements.md`.

## Architecture

### Layering

Each layer calls only the layers below it. Pages and route handlers never touch the database directly; domain functions never import Next.js or Drizzle types.

```mermaid
graph TD
    A["src/app/** (Server Components, route handlers, Server Actions)"] --> B["src/server/http/ (defineRoute pipeline, AppError)"]
    B --> C["src/server/services/ (use-cases: auth, org, membership, offer, upload, consent, report, blacklist, appeal, notification, transparency, audit, user-admin)"]
    C --> D["src/server/domain/ (pure functions: lifecycle, risk-signals, consent projection, k-anonymity, audit-chain, offer-code, money, fingerprint, rate-limit decision)"]
    C --> E["src/server/db/ (Drizzle schema, client factory, migrations, seed)"]
    C --> F["src/server/security/ (argon2, session, AES-256-GCM, Ed25519)"]
    C --> G["src/server/integrations/ (Gemini client, PDF text/letter, DNS TXT check)"]
    E --> H[(Neon Postgres / PGlite)]
    G --> I[(Gemini API)]
```

`src/proxy.ts` (Next 16's replacement for `middleware.ts`) generates a per-request CSP nonce, forces dynamic rendering, and sets the baseline security headers (Requirement 46) before any route runs.

### Directory layout

```
src/
  app/                      pages per role, route handlers, server actions
  proxy.ts                  nonce + security headers, forces dynamic rendering
  server/
    http/pipeline.ts        defineRoute, AppError, origin check, error mapping
    services/*.ts            one file per use-case area
    domain/*.ts               pure functions, no I/O
    db/schema/*.ts            Drizzle table definitions
    db/client.ts               pg Pool vs PGlite factory
    db/migrations/*            drizzle-kit output
    db/seed.ts                  seed script (Requirement 54)
    security/*.ts             argon2, session, crypto, signing
    integrations/*.ts         gemini.ts, pdf.ts, dns.ts
    env.ts                     zod-validated environment schema
  components/                 native-HTML building blocks shared by pages
scripts/
  verify-chain.ts              npm run verify-chain (Requirement 41)
  smoke.ts                     npm run smoke -- <url> (Requirement 55)
tests/
  unit/ integration/ security/ e2e/
```

### Request pipeline (Requirement 42, 5, 44)

```mermaid
sequenceDiagram
    participant Client
    participant Proxy as proxy.ts
    participant Route as defineRoute handler
    Client->>Proxy: HTTP request
    Proxy->>Proxy: set CSP nonce + security headers
    Proxy->>Route: forward
    Route->>Route: 1. Origin check (state-changing methods only) -> FORBIDDEN
    Route->>Route: 2. Rate limit (DB fixed window) -> RATE_LIMITED + Retry-After
    Route->>Route: 3. Session lookup (sha256 cookie token) -> UNAUTHENTICATED
    Route->>Route: 4. Role check against route's allowed roles -> FORBIDDEN
    Route->>Route: 5. Zod .strict() parse of body/query -> VALIDATION_ERROR
    Route->>Route: 6. handler(ctx) runs service, catches AppError -> HTTP status
    Route-->>Client: JSON / redirect
```

`defineRoute` is the single place requirement 5.1 ("one central role-permission matrix") and 42 (CSRF + mass assignment) are enforced; every route handler is a thin wrapper around it, which is also what the RBAC-matrix test (Requirement 51.4) drives against.

### Two-directional verification pipeline (Requirements 9, 15, 16, 17, 18, 20, 21, 22, 13)

```mermaid
flowchart TD
    I[HR issues offer] --> IC["Create Issued_Offer: VERIFIED, OFFERED<br/>Offer_Code + Letter_Hash + Ed25519 signature (9, 10)"]
    U[Candidate uploads PDF] --> V{"magic bytes %PDF-<br/>and size <= 4MB? (15.1-15.3)"}
    V -- no --> R0[Reject: VALIDATION_ERROR / PAYLOAD_TOO_LARGE]
    V -- yes --> H[Compute Letter_Hash server-side (15.6)]
    H --> M1{"hash == Issued_Offer<br/>of this candidate's email? (16.2)"}
    M1 -- yes --> VERIFIED[Link to Issued_Offer, VERIFIED]
    M1 -- no --> M2{"hash matches an Issued_Offer<br/>of a different email, or another<br/>candidate's upload? (16.3)"}
    M2 -- yes --> DUP["Uploaded_Offer REJECTED<br/>DUPLICATE_OF_OTHER_CANDIDATE"]
    M2 -- no --> M3{"letter text contains an Offer_Code<br/>that is unknown, or known but hash differs? (16.4)"}
    M3 -- yes --> TAMPER["Uploaded_Offer REJECTED<br/>ISSUER_RECORD_MISMATCH"]
    M3 -- no --> EX["Extract fields: Gemini (15s timeout) -> schema valid?<br/>else Rule_Extractor fallback (20, 21, 22)"]
    EX --> RISK["Risk_Analyzer: deterministic signals (17)"]
    RISK --> CRIT{"any CRITICAL signal?"}
    CRIT -- yes --> REJ["Uploaded_Offer REJECTED, lists all signals (16.6)"]
    CRIT -- no --> PEND["Uploaded_Offer PENDING_VERIFICATION<br/>routed to matched Verified_Organization queue<br/>or platform admin queue (16.7, 16.8)"]
    PEND --> HRDEC{"HR of routed org decides"}
    HRDEC -- verify --> OK[VERIFIED, Compensation_Fields = confirmed values (18.2)]
    HRDEC -- reject --> NO[REJECTED + reason (18.4)]
    PEND --> ADMINREASSIGN["Admin: reassign to an org, or reject (18.9, 18.10)"]
    VERIFIED -. "valid_until passed while OFFERED" .-> EXPIRE["Verification_Status -> EXPIRED (13)"]
    OK -. "valid_until passed while OFFERED" .-> EXPIRE
```

Expiry (Requirement 13) is computed lazily on every read of an affected Offer and also swept by a scheduled route (`POST /api/cron/expire-offers`, header `x-cron-secret` checked against `CRON_SECRET`) so stale offers do not depend on a page view to flip.

### Consent lifecycle (Requirements 23-28)

```mermaid
sequenceDiagram
    participant HR
    participant Candidate
    participant DB as consent_grants (query-level check)
    HR->>Candidate: Consent_Request (fields, purpose, expiry <= 14d) (25)
    Candidate->>Candidate: Approve (subset of fields, subset of VERIFIED offers) or Deny (26)
    Candidate->>DB: ACTIVE Consent_Grant created
    HR->>DB: read consent-shared offer data
    DB->>DB: single query: grant.hr_user_id = requester AND status='ACTIVE'<br/>AND now() < expires_at AND offer in granted_offer_ids (27.1)
    DB-->>HR: projected fields (subset of granted_fields) or FORBIDDEN
    DB->>DB: write Access_Log_Entry (GRANTED/DENIED) before response (28.1)
    Candidate->>DB: Revoke grant
    DB->>DB: status='REVOKED' commits
    HR->>DB: read again
    DB-->>HR: FORBIDDEN (27.4, 27.6) — enforced from the next read onward
```

The `Other_Offer_Check` (Requirement 24) runs the same enforcement path but only ever returns a count (never Offer details) when no Consent_Grant covers the request.

### Fraud, blacklist and appeal (Requirements 30-34)

```mermaid
flowchart LR
    RPT["Fraud_Report (OPEN)<br/>reporter != subject's own report twice (30)"] --> TAKE["Admin takes it: UNDER_INVESTIGATION<br/>assigned_admin = that admin (31.2)"]
    TAKE --> NOTES["Investigation notes appended (31.3)"]
    NOTES --> DEC{"Assigned admin decides<br/>reporter cannot decide own report (31.6, 31.7)"}
    DEC -- DISMISSED --> END1[Reporter notified (29.6)]
    DEC -- SUBSTANTIATED --> BL["Blacklist_Entry ACTIVE<br/>linked to report, one entry per subject (32.1, 32.4)"]
    BL --> ENF["Enforcement: issuance, review decisions,<br/>consent reads, uploads blocked for the target (32.5-32.8)"]
    BL --> PUB["Public_Blacklist_Page lists it, masked identity (34)"]
    BL --> APPEAL{"Blacklist_Subject files Appeal<br/>(not the creator, one appeal per entry) (33.1-33.3)"}
    APPEAL -- filed --> UNDER["Blacklist_Entry UNDER_APPEAL<br/>enforcement AND public listing continue (33.4, 34.5)"]
    UNDER --> RESOLVE{"Different admin than the entry's<br/>creator resolves (33.5-33.7)"}
    RESOLVE -- UPHELD --> BL
    RESOLVE -- OVERTURNED --> OVER["Blacklist_Entry OVERTURNED<br/>enforcement ends (33.6)"]
```

### Audit hash chain (Requirements 40-41)

```mermaid
flowchart LR
    TX["Business write (any service)"] --> LOCK["pg_advisory_xact_lock(audit) (40.4)"]
    LOCK --> READ["read Chain_Head_Hash (max seq)"]
    READ --> HASH["hash = sha256(prevHash + canonicalJSON(event fields)) (40.3)"]
    HASH --> APPEND["INSERT audit_events, same transaction as the business write (40.1)"]
    APPEND --> COMMIT{"transaction commits?"}
    COMMIT -- no --> ROLLBACK["no Audit_Event persisted (40.6)"]
    COMMIT -- yes --> CHAIN["chain extended by exactly one link"]
    VERIFY["Chain_Verifier (admin route + npm script) (41)"] --> RECOMPUTE["recompute every hash in seq order"]
    RECOMPUTE --> CMP{"matches stored hash and prev_hash?"}
    CMP -- yes --> OK["OK: count + Chain_Head_Hash"]
    CMP -- no --> FAIL["FAILED: first broken sequence number"]
```

A `BEFORE UPDATE OR DELETE OR TRUNCATE` trigger on `audit_events` raises an exception unconditionally (Requirement 40.7), independent of the application code path.

## Components and Interfaces

### `src/server/http/pipeline.ts`

```ts
type Role = 'CANDIDATE' | 'COMPANY_ADMIN' | 'HR' | 'PLACEMENT_COORDINATOR' | 'PLATFORM_ADMIN';

function defineRoute<TBody = undefined, TQuery = undefined>(config: {
  roles?: Role[];                 // omit = any authenticated user; use 'PUBLIC' sentinel route for no session
  public?: boolean;
  rateLimit?: { key: (ctx: { ip: string; userId?: string }) => string; limit: number; windowSeconds: number };
  body?: ZodSchema<TBody>;        // parsed with .strict()
  query?: ZodSchema<TQuery>;
  handler: (ctx: { user: SessionUser | null; body: TBody; query: TQuery; req: NextRequest }) => Promise<Response>;
}): (req: NextRequest) => Promise<Response>;

class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public fieldErrors?: Record<string, string>);
}
```

`ErrorCode` is exactly the `Error_Code` enum from the requirements glossary (Requirement 42, 47): `VALIDATION_ERROR` (400), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429).

### `src/server/domain/*` (pure, no I/O — the property-test surface)

```ts
// lifecycle.ts (Requirement 12)
type LifecycleStatus = 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'JOINED';
function nextLifecycleStatus(current: LifecycleStatus, actor: 'CANDIDATE' | 'HR', requested: LifecycleStatus): LifecycleStatus | null; // null = not permitted (caller -> CONFLICT)

// risk-signals.ts (Requirement 17, 22)
type RiskCode = 'ISSUER_RECORD_MISMATCH' | 'DUPLICATE_OF_OTHER_CANDIDATE' | 'BLACKLISTED_ISSUER'
  | 'UPFRONT_PAYMENT_REQUEST' | 'DOMAIN_MISMATCH' | 'FREE_EMAIL_SENDER'
  | 'COMPENSATION_MISMATCH' | 'URGENCY_PRESSURE' | 'MISSING_FIELDS';
function analyzeRisk(input: {
  letterText: string; extraction: ExtractionResult; uploaderEmail: string;
  matchedOrg?: { emailDomain: string; legalName: string };
  blacklistedOrgIdentifiers: { domains: string[]; names: string[] };
  freeEmailDomains: string[];
}): { code: RiskCode; severity: 'CRITICAL' | 'HIGH' | 'MEDIUM'; explanation: string }[];

// consent.ts (Requirement 27)
function projectConsentFields(grant: { grantedFields: ShareableField[]; grantedOfferIds: string[]; status: 'ACTIVE' | 'REVOKED'; expiresAt: Date }, offer: Offer, now: Date): Partial<Record<ShareableField, unknown>> | 'FORBIDDEN';

// k-anonymity.ts (Requirement 35, 36, 37)
function suppressSmallGroups<K extends string>(groups: Record<K, { ctcs: number[] }>, k: number): Record<K, { median: number; bands: Record<Band, number> } | 'NOT_ENOUGH_DATA'>;

// audit-chain.ts (Requirement 40, 41)
function canonicalize(fields: AuditEventFields): string;          // deterministic JSON
function computeEventHash(prevHash: string, fields: AuditEventFields): string;
function verifyChain(events: { seq: number; prevHash: string; hash: string; fields: AuditEventFields }[]): { ok: true; count: number; headHash: string } | { ok: false; brokenSeq: number };

// offer-code.ts (Requirement 9.6, 16.10)
function generateOfferCode(year: number): string; // OT-YYYY-XXXX-XXXX, Crockford base32, crypto.getRandomValues

// money.ts (Requirement 21.1, 21.4)
function formatIndianRupees(amount: number): string;   // "₹12,50,000"
function parseIndianRupees(text: string): number | null; // handles ₹, Rs., "12.5 LPA", lakh/crore commas

// fingerprint.ts (Requirement 9.7, 11)
function normalizedRole(title: string): string;
function termsFingerprint(input: { orgId: string; candidateEmail: string; role: string; ctc: number; joiningDate: string }): string; // sha256

// rate-limit.ts (Requirement 44)
function decideRateLimit(counter: { count: number; windowStart: Date } | null, now: Date, limit: number, windowSeconds: number): { allow: boolean; nextCount: number; windowStart: Date; retryAfterSeconds?: number };
```

### `src/server/services/*` (one DB transaction per use-case; business write + audit append + notification insert together)

| File | Responsibility | Requirements |
| --- | --- | --- |
| `auth.ts` | register (candidate/company/HR), login, logout, profile update, suspend/reactivate | 1-6 |
| `organization.ts` | DNS check, verify/reject org, HR membership approve/revoke | 7, 8 |
| `offer.ts` | issue, register query, lifecycle transition, expiry sweep | 9-14 |
| `upload.ts` | accept upload, hash/code matching, extraction + risk, routing, HR/admin verify-reject | 15-22 |
| `consent.ts` | discoverable setting, other-offer check, consent request/approve/deny/revoke, access log | 23-28 |
| `notification.ts` | create, list, mark read | 29 |
| `fraud.ts` | report, take, note, decide | 30, 31 |
| `blacklist.ts` | create entry, enforcement lookups, appeal, resolve | 32, 33, 34 |
| `transparency.ts` | dashboard aggregates, compare page, coordinator stats, admin stats | 35-38 |
| `audit.ts` | append (advisory lock), verify chain | 40, 41 |
| `user-admin.ts` | create coordinator/institution, search users | 3, 38 |
| `document.ts` | encrypt/decrypt/serve letters and evidence files | 45 |
| `rate-limiter.ts` | DB-backed counter read/increment wrapping `decideRateLimit` | 44 |

### `src/server/security/*` and `src/server/integrations/*`

- `security/password.ts`: `hashPassword`, `verifyPassword` (`@node-rs/argon2`, m=19456 KiB, t=2, p=1), plus a module-level fixed dummy hash for unknown-email timing parity (4.1, 4.2).
- `security/session.ts`: `createSession`, `readSession` (sha256 token digest, `__Host-` cookie, 12h TTL) (4.4-4.8).
- `security/crypto.ts`: `encrypt(bytes): {ciphertext, iv, tag}`, `decrypt({ciphertext, iv, tag}): bytes` over `node:crypto` AES-256-GCM (45.1-45.3).
- `security/signing.ts`: `sign(payload): sig`, `verify(payload, sig): boolean` over `node:crypto` Ed25519 (10.4-10.6).
- `integrations/pdf.ts`: `extractText(pdfBytes, maxPages=5)` (unpdf), `renderLetter(offer): pdfBytes` (pdf-lib, deterministic layout for byte-identical output per 10.2).
- `integrations/gemini.ts`: `extractWithAI(text): ExtractionResult | null` (`@google/genai`, 15s abort, delimited untrusted-data prompt per 22.2, strict Zod-validated output, cache by `sha256(text):model`).
- `integrations/dns.ts`: `checkDomainTxt(domain): 'FOUND'|'NOT_FOUND'|'ERROR'` (Node `dns.resolveTxt`, 5s timeout) (7.3).
- `integrations/rule-extractor.ts`: pattern-based extraction (company, issuer emails, role, CTC/Fixed/Variable, joining date, candidate name, referenced code) (21.1-21.2).

### Route list (method, path, roles, purpose, requirements) — this table becomes the README API reference (53.4)

| Method & Path | Roles | Purpose | Reqs |
| --- | --- | --- | --- |
| POST `/api/auth/register/candidate` | PUBLIC | Candidate signup | 1, 3 |
| POST `/api/auth/register/company` | PUBLIC | Company + Company_Admin signup | 2, 3 |
| POST `/api/auth/register/hr` | PUBLIC | HR signup under a Verified_Organization | 2, 3 |
| POST `/api/auth/login` | PUBLIC | Login, create session | 4 |
| POST `/api/auth/logout` | any | End session | 4 |
| PATCH `/api/me` | CANDIDATE | Update profile fields | 1 |
| PATCH `/api/me/privacy` | CANDIDATE | Toggle Discoverable_Setting | 23 |
| GET `/verify`, GET `/verify/[code]` (page) | PUBLIC | Verify UI | 19 |
| POST `/api/verify` | PUBLIC | Verify by hash/code | 19 |
| GET `/api/blacklist` | PUBLIC | Public blacklist list | 34 |
| GET `/api/transparency` | PUBLIC (cached 60s) | Aggregate stats | 35 |
| GET `/api/health` | PUBLIC | App + DB health | 55 |
| POST `/api/cron/expire-offers` | SYSTEM (`CRON_SECRET` header) | Expiry sweep | 13 |
| POST `/api/admin/organizations/:id/dns-check` | PLATFORM_ADMIN | Run DNS TXT check | 7 |
| POST `/api/admin/organizations/:id/verify` | PLATFORM_ADMIN | Verify org | 7 |
| POST `/api/admin/organizations/:id/reject` | PLATFORM_ADMIN | Reject org | 7 |
| GET `/api/admin/organizations` | PLATFORM_ADMIN | Pending org queue | 7 |
| GET `/api/company/memberships` | COMPANY_ADMIN | List HR memberships | 8 |
| POST `/api/company/memberships/:id/approve` | COMPANY_ADMIN | Approve HR | 8 |
| POST `/api/company/memberships/:id/revoke` | COMPANY_ADMIN | Revoke HR | 8 |
| POST `/api/hr/offers` | HR | Issue offer | 9, 10 |
| GET `/api/offers` | HR, COMPANY_ADMIN | Org offer register (paginated/filtered) | 11 |
| GET `/api/offers/:id` | HR, COMPANY_ADMIN, CANDIDATE (scoped) | Offer detail + history | 11, 12, 14 |
| POST `/api/offers/:id/transition` | CANDIDATE, HR | Lifecycle transition | 12 |
| GET `/api/offers/:id/other-offer-check` | HR | Run Other_Offer_Check | 24 |
| GET `/api/candidate/offers` | CANDIDATE | Candidate's offers | 14 |
| GET `/api/candidate/compare` | CANDIDATE | Compare page data | 36 |
| GET `/api/documents/:id` | scoped per 45.5-45.6 | Decrypted letter/evidence download | 45 |
| POST `/api/candidate/uploads` | CANDIDATE | Upload offer letter | 15, 16 |
| GET `/api/hr/queue` | HR | Routed verification queue | 18 |
| POST `/api/hr/queue/:offerId/verify` | HR | Confirm compensation, verify | 18 |
| POST `/api/hr/queue/:offerId/reject` | HR | Reject with reason | 18 |
| GET `/api/admin/queue` | PLATFORM_ADMIN | Platform admin verification queue | 18 |
| POST `/api/admin/queue/:offerId/reassign` | PLATFORM_ADMIN | Reassign to an org | 18 |
| POST `/api/admin/queue/:offerId/reject` | PLATFORM_ADMIN | Reject with reason | 18 |
| POST `/api/consent-requests` | HR | Request consent | 25 |
| GET `/api/candidate/consent-requests` | CANDIDATE | Pending requests | 26 |
| POST `/api/candidate/consent-requests/:id/approve` | CANDIDATE | Approve, create grant | 26 |
| POST `/api/candidate/consent-requests/:id/deny` | CANDIDATE | Deny | 26 |
| GET `/api/candidate/consent-grants` | CANDIDATE | List own grants | 26 |
| POST `/api/candidate/consent-grants/:id/revoke` | CANDIDATE | Revoke | 26, 27 |
| GET `/api/hr/consent-grants/:id` | HR | Read consent-shared fields | 27 |
| GET `/api/candidate/access-log` | CANDIDATE | Access_Log_Entries | 28 |
| GET `/api/notifications` | any | List notifications | 29 |
| POST `/api/notifications/:id/read` | any | Mark one read | 29 |
| POST `/api/notifications/read-all` | any | Mark all read | 29 |
| POST `/api/fraud-reports` | any authenticated | Submit report (+ evidence) | 30 |
| GET `/api/fraud-reports/mine` | any authenticated | Reporter's own reports | 30 |
| GET `/api/admin/fraud-reports` | PLATFORM_ADMIN | Queue | 31 |
| POST `/api/admin/fraud-reports/:id/take` | PLATFORM_ADMIN | Take report | 31 |
| POST `/api/admin/fraud-reports/:id/notes` | PLATFORM_ADMIN (assigned) | Add note | 31 |
| POST `/api/admin/fraud-reports/:id/decide` | PLATFORM_ADMIN (assigned) | Substantiate/dismiss | 31 |
| POST `/api/admin/blacklist` | PLATFORM_ADMIN | Create entry from substantiated report | 32 |
| POST `/api/blacklist/:id/appeal` | subject only | File appeal | 33 |
| POST `/api/admin/appeals/:id/resolve` | PLATFORM_ADMIN (not entry creator) | Uphold/overturn | 33 |
| GET `/api/coordinator/offers` | PLACEMENT_COORDINATOR | Institution offers | 37 |
| GET `/api/coordinator/stats` | PLACEMENT_COORDINATOR | Institution aggregates | 37 |
| GET `/api/admin/stats` | PLATFORM_ADMIN | Platform totals + queue counts | 38 |
| GET `/api/admin/audit/verify` | PLATFORM_ADMIN | Chain verification | 41 |
| POST `/api/admin/users/:id/suspend` | PLATFORM_ADMIN | Suspend account | 6 |
| POST `/api/admin/users/:id/reactivate` | PLATFORM_ADMIN | Reactivate account | 6 |
| POST `/api/admin/coordinators` | PLATFORM_ADMIN | Create coordinator | 3 |
| POST `/api/admin/institutions` | PLATFORM_ADMIN | Create institution | 3 |

An automated test (`tests/integration/readme-api-sync.test.ts`) diffs this table (duplicated into the README, Requirement 53.4) against the actual route tree so README drift fails CI (53.5).

## Data Models

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    INSTITUTIONS ||--o{ USERS : "scopes candidates/coordinators"
    USERS ||--o{ ORGANIZATIONS : administers
    ORGANIZATIONS ||--o{ ORG_MEMBERSHIPS : has
    USERS ||--o{ ORG_MEMBERSHIPS : "HR holds"
    ORGANIZATIONS ||--o{ OFFERS : issues_or_reviews
    USERS ||--o{ OFFERS : "candidate linked"
    OFFERS ||--o{ OFFER_STATUS_HISTORY : has
    OFFERS }o--|| DOCUMENTS : letter
    USERS ||--o{ CONSENT_REQUESTS : requests
    USERS ||--o{ CONSENT_REQUESTS : addressed_to
    CONSENT_REQUESTS ||--o| CONSENT_GRANTS : decided_into
    CONSENT_GRANTS ||--o{ CONSENT_ACCESS_LOGS : produces
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ FRAUD_REPORTS : files
    FRAUD_REPORTS ||--o{ INVESTIGATION_NOTES : has
    FRAUD_REPORTS ||--o| BLACKLIST_ENTRIES : substantiates
    BLACKLIST_ENTRIES ||--o| APPEALS : appealed_by
    APPEALS }o--o| DOCUMENTS : evidence
    FRAUD_REPORTS }o--o| DOCUMENTS : evidence
```

| Table | Key columns | Constraints / indexes | Reqs |
| --- | --- | --- | --- |
| `institutions` | id uuid pk, name text unique | | 1 |
| `users` | id pk, role enum, full_name, email, password_hash, institution_id fk null, academic_program, graduation_year, status enum(ACTIVE,SUSPENDED), suspended_reason, privacy_discoverable bool default true | unique `lower(email)`; `CHECK` institution_id required when role in (CANDIDATE, PLACEMENT_COORDINATOR); idx(institution_id) | 1, 3, 6, 23, 48.1 |
| `sessions` | id, user_id fk, token_hash (sha256) unique, expires_at | idx(user_id); unique(token_hash) | 4, 48.1 |
| `organizations` | id, legal_name, email_domain unique, website, status enum(PENDING,VERIFIED,REJECTED), dns_token, dns_check_result enum, dns_check_at, decided_by fk, decided_at, rejection_reason, admin_user_id fk | unique(email_domain); idx(status) | 2, 7 |
| `org_memberships` | id, org_id fk, user_id fk, status enum(PENDING,APPROVED,REVOKED) | unique(org_id,user_id); idx(user_id); idx(org_id,status) | 2, 8 |
| `offers` | id, public_code unique, org_id fk null, candidate_id fk null, candidate_email, role_title, normalized_role, ctc_total/ctc_fixed/ctc_variable int, joining_date, valid_until, work_location, lifecycle_status enum, verification_status enum, source enum(ISSUED,UPLOADED), issuer_user_id fk null, terms_fingerprint, document_id fk null, letter_hash, signature, extraction_method enum null, extraction_model, risk_signals jsonb, referenced_code, rejection_reason, reviewed_by, reviewed_at | `CHECK (ctc_fixed > 0 AND ctc_total > 0 AND ctc_fixed + ctc_variable <= ctc_total)`; partial unique `(org_id, terms_fingerprint) WHERE org_id IS NOT NULL` (9.7); idx(public_code) unique; idx(candidate_id); idx(org_id, lifecycle_status, verification_status); idx(letter_hash); idx(terms_fingerprint) | 9-22, 48.1 |
| `offer_status_history` | id, offer_id fk, previous_status, new_status, actor_user_id fk null, note, created_at | idx(offer_id, created_at) | 12 |
| `documents` | id, ciphertext bytea, iv bytea(12), tag bytea, sha256, size, mime, kind enum(OFFER_LETTER,EVIDENCE) | idx(sha256) | 45 |
| `consent_requests` | id, hr_user_id fk, org_id fk, candidate_id fk, requested_fields text[], purpose, expires_at, status enum(PENDING,APPROVED,DENIED,EXPIRED) | partial unique `(org_id, candidate_id) WHERE status='PENDING'` (25.4); idx(candidate_id, status) | 25, 26, 48.1 |
| `consent_grants` | id, consent_request_id fk unique, hr_user_id fk, candidate_id fk, granted_fields text[], granted_offer_ids uuid[], status enum(ACTIVE,REVOKED), expires_at, revoked_at | idx(hr_user_id, candidate_id, status) | 26, 27, 48.1 |
| `consent_access_logs` | id, hr_user_id fk, org_id fk, candidate_id fk, consent_grant_id fk null, outcome enum(GRANTED,DENIED), returned_fields text[], created_at | idx(candidate_id, created_at desc) | 28 |
| `notifications` | id, user_id fk, type, payload jsonb, read bool default false, created_at | idx(user_id, read, created_at desc) | 29, 48.1 |
| `fraud_reports` | id, reporter_id fk, subject_type enum, subject_ref, category enum, description, status enum(OPEN,UNDER_INVESTIGATION,SUBSTANTIATED,DISMISSED), assigned_admin_id fk null, decided_by fk null, decision_reason, decided_at | partial unique `(reporter_id, subject_type, subject_ref) WHERE status IN ('OPEN','UNDER_INVESTIGATION')` (30.7); idx(status); idx(assigned_admin_id) | 30, 31, 48.1 |
| `investigation_notes` | id, fraud_report_id fk, author_id fk, note, created_at | idx(fraud_report_id, created_at) | 31 |
| `blacklist_entries` | id, fraud_report_id fk unique, subject_type enum(ORGANIZATION,HR_USER,CANDIDATE_USER), subject_id, reason, status enum(ACTIVE,UNDER_APPEAL,OVERTURNED), created_by fk | partial unique `(subject_type, subject_id) WHERE status IN ('ACTIVE','UNDER_APPEAL')` (32.4); idx(subject_type, subject_id, status) | 32, 48.1 |
| `appeals` | id, blacklist_entry_id fk unique, filed_by fk, explanation, evidence_document_id fk null, status enum(OPEN,UPHELD,OVERTURNED), resolved_by fk null, resolution_reason, resolved_at | unique(blacklist_entry_id) (33.3) | 33 |
| `audit_events` | seq bigserial pk, actor_id, actor_role, action, target_type, target_id, metadata jsonb, prev_hash, hash, created_at | trigger blocks UPDATE/DELETE/TRUNCATE (40.7); idx(seq) unique | 40, 41, 48.1 |
| `rate_limits` | key text, window_start timestamptz, count int | pk(key, window_start) | 44, 48.1 |
| `extraction_cache` | key text pk (`sha256(letterHash):model`), result jsonb, created_at | | 20.5 |

All enums are Postgres `CHECK` constraints or native enum types (13.4). All internal identifiers are `uuid` generated with `gen_random_uuid()` (43.3).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies here: the domain layer (`src/server/domain/*`) is a set of pure functions over structured business data — a lifecycle state machine, a deterministic risk analyzer, a parser/printer pair for letters and money, a consent projection, a k-anonymity aggregator, a hash-chain verifier, and crypto round trips. These are exactly the kind of input/output logic property-based testing is built for. The prework analysis above classified every explicit "(property)"/"round-trip"/"determinism" acceptance criterion in `requirements.md`; the remaining acceptance criteria (page behavior, RBAC outcomes, specific flows) are covered by unit, integration, security-negative, RBAC-matrix and e2e/axe tests in the Testing Strategy instead.

### Property 1: Signature round trip and tamper detection

For all canonical signing payloads, signing then verifying the unmodified payload succeeds, and verifying any payload that differs from the signed one in at least one byte fails.

**Validates: Requirements 10.6**

### Property 2: Lifecycle transitions follow the permitted table

For all sequences of (actor, requested-status) transition attempts applied to an Offer, the resulting Lifecycle_Status equals the status obtained by replaying only the transitions the permitted-transition table allows for each actor, in order, and every disallowed attempt is rejected without changing the status.

**Validates: Requirements 12.1, 12.2, 12.7**

### Property 3: Risk analysis is deterministic

For all letter text, Extraction_Result and lookup-data inputs, calling the Risk_Analyzer twice with the same inputs produces the same set of Risk_Signal codes and severities.

**Validates: Requirements 17.10**

### Property 4: Official letter print/parse round trip

For all valid Issued_Offer field combinations, generating the official letter and then extracting and rule-parsing its text recovers the Organization legal name, role title, CTC, Fixed, Variable, joining date and Offer_Code exactly.

**Validates: Requirements 21.3**

### Property 5: Indian rupee amount round trip

For all non-negative integer rupee amounts, formatting the amount in Indian rupee notation and parsing the formatted text with the Rule_Extractor returns the original amount.

**Validates: Requirements 21.4**

### Property 6: AI extraction cannot remove serious signals

For all letters, the set of CRITICAL and HIGH Risk_Signals produced using an AI-assisted Extraction_Result is a superset of the CRITICAL and HIGH Risk_Signals produced using the Rule_Extractor's result on the same letter.

**Validates: Requirements 22.6**

### Property 7: Consent responses never exceed the grant

For all Consent_Grants and Offers, the field names present in a consent-shared response are a subset of that grant's granted Shareable_Fields.

**Validates: Requirements 27.3, 27.5**

### Property 8: Revocation is effective immediately for all future reads

For all Consent_Grants, every read attempted after that grant's revocation transaction commits is rejected with FORBIDDEN, regardless of how many reads succeeded before the revocation.

**Validates: Requirements 26.5, 27.4, 27.6**

### Property 9: Compensation statistics respect k-anonymity

For all datasets of grouped Offers and all K_Threshold values, a group's compensation statistics are published only when the group has at least K_Threshold VERIFIED Offers; every smaller group reports "Not enough data" instead of a number.

**Validates: Requirements 35.3, 35.4, 35.8, 36.2, 37.4**

### Property 10: The audit chain never forks

For all sets of concurrently appended Audit_Events, the resulting chain is linear: each event's previous hash equals the event hash of exactly one other event in the set (or the genesis zero-hash), and no two events share the same previous hash.

**Validates: Requirements 40.4, 40.5**

### Property 11: Canonical audit serialization round trip

For all Audit_Event field values, serializing to canonical JSON and parsing the result returns equal field values, and serializing two equal field values produces identical text.

**Validates: Requirements 40.9**

### Property 12: Document encryption round trip and tamper detection

For all byte sequences, decrypting the AES-256-GCM encryption of the sequence returns the original sequence, and decrypting a ciphertext, IV or tag with any single byte modified fails.

**Validates: Requirements 45.3**

### Property 13: Rate limiter never admits more than the configured limit

For all sequences of timestamped requests under a fixed window and limit, the number of requests the limiter allows within any single window never exceeds the configured limit, independent of the arrival order of requests within that window.

**Validates: Requirements 44.1, 44.2, 44.3, 44.5**

## Error Handling

Every `AppError` thrown inside a `defineRoute` handler is mapped to exactly one `Error_Code` / HTTP status (Requirement 42, glossary):

| Error_Code | HTTP | Raised when |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Zod schema failure, business validation (compensation rules, date rules, reason length) |
| `UNAUTHENTICATED` | 401 | No valid session on a protected route handler/Server Action |
| `FORBIDDEN` | 403 | Role-permission matrix denial, membership/blacklist enforcement, consent revoked/expired, separation-of-duties violation |
| `NOT_FOUND` | 404 | Record outside the caller's ownership/Organization/Institution scope (object-level authorization, Requirement 43), or genuinely missing |
| `CONFLICT` | 409 | Duplicate registration/organization/fingerprint, invalid state transition, concurrent decision race, re-decision of a non-pending item |
| `PAYLOAD_TOO_LARGE` | 413 | Upload/evidence file exceeds its byte limit |
| `RATE_LIMITED` | 429 | Rate limiter rejection; response includes `Retry-After` |

Unexpected (non-`AppError`) exceptions are caught at the top of `defineRoute`: the server logs the error with a correlation ID (excluding passwords, tokens, keys, document bytes) and the client receives a generic message plus the correlation ID only — no stack trace, SQL text or file path (Requirement 47.1-47.2). `src/server/env.ts` validates all required environment variables with Zod at boot and exits with the variable name (never its value) on failure (47.3-47.4).

Unauthenticated requests to protected **pages** are redirected to `/login` by `proxy.ts`; unauthenticated requests to protected **route handlers/Server Actions** return `UNAUTHENTICATED` JSON (Requirement 5.2-5.3).

## Testing Strategy

**Dual approach.** Unit and integration tests cover specific examples, edge cases, RBAC outcomes and error conditions. Property-based tests (fast-check, ≥100 runs per `vitest.config.ts`) cover the 13 properties above. Both are required; property tests are not a substitute for the RBAC matrix, security-negative tests or e2e flows.

| Layer | Tool | Scope | Reqs |
| --- | --- | --- | --- |
| Unit | Vitest | `src/server/domain/*` pure functions, money, fingerprint, offer-code uniqueness/format | 51.1 |
| Property | Vitest + fast-check | The 13 properties above, tagged `Feature: offertrust-portal, Property N: <text>`, ≥100 iterations each | 51.2 |
| Integration | Vitest + PGlite, fresh DB per test file, production migrations applied | services end-to-end (issue→verify, upload→route→decide, consent request→grant→revoke→read, fraud→blacklist→appeal), seed idempotence (54.2, run-twice diff) | 51.3 |
| RBAC matrix | Vitest, data-driven | every route × every role × Visitor → expected status; fails if a route exists outside the matrix | 51.4, 51.5 |
| Security negative | Vitest | cross-tenant 404s, unknown-key rejection, role self-assignment, missing/foreign Origin, rate limits, upload magic-byte/size, consent revocation, appeal-by-non-subject, decision-by-reporter, appeal-resolution-by-entry-creator, audit UPDATE/DELETE rejection, Confidential_Data absent from unauthenticated responses | 51.6 |
| Gemini test double | Vitest mock | no test calls the real Gemini API | 51.7 |
| E2E | Playwright | issuance + candidate verification of genuine/tampered/scam sample letters; consent request→grant→read→revoke; report→blacklist→appeal; public verification | 51.8 |
| Accessibility | @axe-core/playwright | main page of every role + every public page, fail on any violation | 51.9 |
| Coverage | `@vitest/coverage-v8` thresholds in `vitest.config.ts` | ≥80% lines, ≥70% branches on `src/server/**` | 51.10 |

### CI (GitHub Actions, Requirement 52)

| Job | Steps |
| --- | --- |
| `quality` | format check, lint, `tsc --noEmit` |
| `test` | unit + property + integration (PGlite) + RBAC + security, with coverage, fail under threshold |
| `e2e` | production build, start, Playwright + axe |
| `audit` | `npm audit --omit=dev --audit-level=high` |

The workflow fails the run if any job fails (52.2), fails if a tracked env file other than `.env.example` exists (52.3), and publishes the coverage report as an artifact (52.4).

## UI/UX Design

### Concept (Phase 2 "Develop" already resolved)

The mental model — a **role-based workspace**: every role lands on a dashboard framed as a task inbox ("what needs my attention") with exactly one primary action per screen — is already locked in the architecture decisions, so this design does not re-run the three-concepts divergence step; it starts from Phase 2 "Deliver."

### Core user journeys

**Candidate: upload → verify → share**
```mermaid
flowchart LR
    A[Register w/ institution] --> B[See dashboard: offers + unread notifications]
    B --> C[Upload a letter PDF]
    C --> D[Wait <=30s, see Verification_Status + Risk_Signals + plain-language reason]
    D --> E[Review Consent_Requests from HR]
    E --> F[Approve with chosen fields/offers, or deny]
    F --> G[Watch Access_Log and revoke anytime]
```

**HR: issue → track → consent check**
1. Register under a Verified_Organization, wait for Company_Admin approval (dashboard shows PENDING status).
2. Issue an offer through a form bound to the HR's own organization (no free-text company field).
3. Watch the organization register for lifecycle updates; review routed uploads in the Verification_Queue.
4. Run an Other_Offer_Check on a related candidate; if the count alone isn't enough, request consent naming fields/purpose/expiry.
5. Read consent-shared data once granted; see access revoked the moment the candidate revokes it.

**Admin: investigate → blacklist → appeal** (numbered, lower visual complexity than the other two)
1. Open a report from the OPEN queue, take it (becomes the assigned investigator).
2. Add investigation notes as evidence is reviewed.
3. Decide SUBSTANTIATED or DISMISSED with a reason.
4. On SUBSTANTIATED, create the Blacklist_Entry; enforcement and public listing start immediately.
5. If appealed, a *different* admin resolves the appeal; the entry stays enforced and publicly listed as "Under appeal" the whole time.

### Information architecture / navigation

One global header (logo, unread-notification count, role-appropriate nav links, logout) built once and reused; `proxy.ts`-enforced redirects back it up so an unauthorized link can never be clicked through to a denied page. Navigation per role shows only the links the role-permission matrix grants that role (Requirement 39.5):

- **Candidate**: My Offers · Upload · Compare · Consent · Access Log · Privacy · Notifications
- **HR**: Dashboard · Issue Offer · Offer Register · Verification Queue · Consent Requests · Notifications
- **Company_Admin**: Org Status · HR Memberships · Offer Register · Notifications
- **Placement_Coordinator**: Institution Dashboard
- **Platform_Admin**: Dashboard (queues) · Organizations · Verification Queue · Fraud · Blacklist/Appeals · Users · Audit Chain
- **Public**: Verify · Blacklist · Transparency

### Screen inventory

| Screen | Role | Purpose | Primary action | Content priority | States | Key/Supporting |
| --- | --- | --- | --- | --- | --- | --- |
| My Offers (hero) | Candidate | See every linked offer with verified status | Open an offer | status badge → company/role/CTC → timeline link | empty (no offers, link to upload), loading, error, success | Key |
| Upload Letter | Candidate | Submit a letter for verification | Choose file & submit | drop/choose control → result panel (aria-live) | idle, uploading, result (verified/pending/rejected), error | Key |
| Offer Detail | Candidate, HR, Company_Admin | Full offer + lifecycle timeline | Transition (accept/decline/withdraw/join) or review | status → fields → timeline → risk signals | loading, read-only (no permitted transition), success toast | Key |
| Compare | Candidate | Compare own VERIFIED offers | — (view only) | side-by-side cards → median CTC → highlight labels | <2 offers (explainer), success | Key |
| Consent Requests | Candidate | Decide pending requests | Approve / deny | requester → fields requested → purpose → expiry | empty, pending list, success | Key |
| Consent Grants | Candidate | Manage active grants | Revoke | org/HR → fields/offers granted → expiry | empty, active list, revoked confirmation | Supporting |
| Access Log | Candidate | See who read my data | — (view only) | time → org/HR → outcome → fields | empty, paginated list | Supporting |
| Privacy Settings | Candidate | Control discoverability | Toggle setting | ON/OFF explainer | success | Supporting |
| HR Dashboard | HR | Task inbox | Go to top queue item | membership status banner → queue counts | PENDING membership (blocked banner), normal | Key |
| Issue Offer | HR | Create an official offer | Submit | candidate email → role/comp → dates | validation errors, duplicate-fingerprint conflict, success (letter link) | Key |
| Offer Register | HR, Company_Admin | Org's full offer history | Open an offer | filters → paginated table | empty, filtered-empty, success | Key |
| Verification Queue | HR | Decide routed uploads | Verify / reject | candidate → extracted fields → risk signals → letter link | empty, list, decided confirmation | Key |
| Consent Request form | HR | Ask for compensation detail | Submit request | candidate → fields → purpose → expiry | validation errors, pending-exists conflict, success | Supporting |
| Company Dashboard | Company_Admin | Org status + DNS token | Copy DNS TXT value | status banner → token → rejection reason | PENDING/REJECTED banner, VERIFIED | Supporting |
| HR Memberships | Company_Admin | Approve/revoke HR | Approve / revoke | name/email → status → request date | empty, list, success | Key |
| Coordinator Dashboard | Placement_Coordinator | Institution outcomes | Open an offer | status counts → paginated table (no individual CTC) | empty, success | Key |
| Admin Dashboard | Platform_Admin | Queues + platform totals | Open top queue | queue counts/links → platform totals | success | Key |
| Organization Review | Platform_Admin | Verify/reject orgs | Verify / reject | legal name/domain → DNS result → applicant | empty, list, decided confirmation | Key |
| Fraud Queue / Investigation | Platform_Admin | Investigate reports | Take / add note / decide | subject → category → description → notes | empty, assigned-to-me, decided confirmation | Key |
| Blacklist & Appeals | Platform_Admin | Create entries, resolve appeals | Create / resolve | target → reason → appeal status | empty, under-appeal, resolved confirmation | Key |
| Chain Verify | Platform_Admin | Prove audit integrity | Run verification | OK/FAILED result + head hash | idle, running, OK, FAILED | Supporting |
| Public Verify | Visitor | Check a letter/code | Submit | result banner (status, org, signature, blacklist) | idle, checking, found, not-found | Key (for visitors) |
| Public Blacklist | Visitor | See enforced entries | — (view only) | target type → category → date → status label | empty, list | Supporting |
| Transparency | Visitor | See aggregate stats | — (view only) | org/role groups → bands → fraud/audit counts | loading, success | Supporting |

### Hero screen: Candidate "My Offers"

This is the screen that makes the platform's core promise — "we tell you which letters are real" — visible first, to the largest and most vulnerable user group. Its status badges, risk-signal explanations and lifecycle timeline are the visual language reused on the HR queue, the admin queues and the Compare page, so designing it first sets the system for everything else.

### UX principles

1. **One primary action per screen** — the task-inbox model only works if every screen answers "what do I do here" in one obvious control.
2. **Status is never color-only** — every Verification_Status, Lifecycle_Status and Risk_Signal carries text and an icon (49.7, 50).
3. **Explain, don't alarm** — every status and risk signal is paired with a plain-language reason that names the evidence (the matched phrase, the domain, the missing field), never a bare warning (17.9, 50.1).
4. **The UI never promises what the server can refuse** — every control reflects the same role-permission matrix the server enforces; a denied action never renders as clickable only to fail (closes a common gap where client-side-only gating leaks).
5. **Summary first, evidence on demand** — review queues (HR, admin) show the decision-relevant summary by default and let the reviewer open the letter/evidence rather than front-loading every field.

**Voice/tone**: plain, calm, factual. Risk signals are described as evidence ("This letter's sender domain doesn't match Acme Corp's verified domain") rather than verdicts ("WARNING: FAKE").

### Accessibility per screen (Requirement 49, baseline on every screen above)

Skip link as first focusable element; header/nav/main/footer landmarks with exactly one `h1`; every control has a programmatic label; invalid fields get `aria-invalid` + `aria-describedby`; async results (upload outcome, verify result, unread-count change) announce through an `aria-live="polite"` region; status is always text+icon; keyboard operability with a visible focus ring everywhere; tables get header cells and a caption (Verification Queue, Offer Register, Coordinator Dashboard, Access Log, Compare are the screens where table semantics matter most).

### UI: design tokens

Tailwind 4 `@theme` CSS variables, system font stack (no web-font request), checked for WCAG AA contrast:

- Color roles: `--color-bg`, `--color-surface`, `--color-border`, `--color-text`, `--color-text-muted`, `--color-primary` / `--color-primary-foreground`, `--color-success` / `-foreground`, `--color-warning` / `-foreground`, `--color-danger` / `-foreground`, `--color-info` / `-foreground`, `--color-focus-ring`. Every text/background pair is checked ≥4.5:1 (normal text) or ≥3:1 (large text/interface components) before being committed (49.9).
- Type scale: `ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; sizes `text-xs` … `text-3xl` at a ~1.2 ratio.
- Spacing scale: 4px base unit (`space-1`…`space-16`).
- Radii: a deliberately small, slightly squared scale (`--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 10px`) — a signature choice away from the generic large-rounded-corner SaaS look.
- Focus ring: 2px solid `--color-focus-ring` with 2px offset, always visible, never `outline: none`.
- Dark mode: a `@media (prefers-color-scheme: dark)` override block for the same tokens; no theme-toggle control is built. `shortcut: single automatic theme, no user toggle; upgrade if a judge or user flags poor contrast in one mode`.

### UI: core components (native HTML only, per steering — no component library)

`<button>` (primary/secondary/danger/ghost via class, ≥44px tap target), `<input>`/`<select>`/`<textarea>` each with a real `<label>`, `<table>` with `<caption>` and scoped `<th>`, status **badge** (icon + text span, background is a role color but never the only signal), **dialog** via native `<dialog>` for destructive confirmations (suspend, reject, blacklist), **toast** via a small `aria-live="polite"` region fed by a one-function hook (no toast library).

### Responsive breakpoints

Mobile-first with Tailwind's default breakpoints (`sm` 640 / `md` 768 / `lg` 1024 / `xl` 1280). No page scrolls horizontally at 320px width (50.2); on small screens, wide tables scroll within their own container while keeping full table semantics.

### Open UI decision points (rule of three — not locked by this design)

No Design canvas is available, so Phase 3 runs in its documented HTML-file fallback mode. This design intentionally does **not** pick the final visual direction. Before any production CSS ships, the task plan includes:

1. **Round 1 — Directions**: 3 standalone HTML files for the hero screen ("My Offers") at `designs/round-1/{a,b,c}.html`, genuinely different in layout/visual language (not just palette swaps), avoiding default purple-blue-gradient/generic-SaaS looks. 🛑 User picks one or rejects all three with reasons.
2. **Round 2 — Variations**: 3 variations of the chosen direction (sharper hierarchy / stronger signature / refined craft) at `designs/round-2/{a,b,c}.html`. 🛑 User picks the winner or names elements to combine.
3. **Round 3 — Critique**: check the winner against this UX brief (primary action clarity, content order, states, WCAG AA, breakpoints); apply only user-approved fixes.
4. **Round 4 — Lock the system**: turn the approved screen into `design-system.md` + a token file.
5. **Round 5 — Roll out**: one more round of 3 for each remaining *key* screen, one version each for *supporting* screens, saved under `designs/final/`.

### Must-haves vs. explicit won't-haves (UI)

Won't-have: UI component library, client-side state-management library, theme-toggle control, drag-and-drop, rich-text editor, infinite scroll (pagination per 48.2 instead), any client-side-only authorization gating.

## Security Controls

| Control | Requirements | Implementation | Test |
| --- | --- | --- | --- |
| Argon2id hashing, dummy-hash timing parity | 4.1, 4.2 | `security/password.ts` | `tests/unit/security/password.test.ts` |
| Single generic login failure message | 4.3, 6.2 | `services/auth.ts` | `tests/security/auth.test.ts` |
| Opaque session token, sha256-only storage, `__Host-` cookie, 12h TTL | 4.4-4.8 | `security/session.ts` | `tests/security/session.test.ts` |
| Origin check on state-changing requests | 42.1-42.2 | `http/pipeline.ts` | `tests/security/csrf.test.ts` |
| DB-backed fixed-window rate limiting + `Retry-After` | 44 | `services/rate-limiter.ts`, `domain/rate-limit.ts` | `tests/security/rate-limit.test.ts`, Property 13 |
| Strict schema, unknown-key rejection (no mass assignment) | 3.2, 42.3-42.5 | `http/pipeline.ts` (`zod .strict()`) | `tests/security/mass-assignment.test.ts` |
| Object-level / tenant-scoped authorization in the query | 43.1-43.2 | every `services/*.ts` read/write predicate | `tests/security/cross-tenant.test.ts` |
| Upload magic-byte + size validation | 15.1-15.3, 30.4-30.6 | `services/upload.ts`, `services/fraud.ts` | `tests/unit/upload-validation.test.ts` |
| AES-256-GCM document encryption at rest | 45.1-45.2, 45.7 | `security/crypto.ts`, `services/document.ts` | `tests/unit/crypto.test.ts`, Property 12 |
| Ed25519 letter signing/verification | 10.4-10.6 | `security/signing.ts` | `tests/unit/signing.test.ts`, Property 1 |
| CSP nonce, HSTS, frame-ancestors none, nosniff, Referrer-Policy, Permissions-Policy | 46 | `src/proxy.ts` | `tests/security/headers.test.ts` |
| Env schema validated at boot | 47.3-47.4 | `server/env.ts` | `tests/unit/env.test.ts` |
| Sanitized error responses + correlation ID | 47.1-47.2 | `http/pipeline.ts` | `tests/security/error-leak.test.ts` |
| Audit append-only (DB trigger) | 40.7 | migration trigger | `tests/integration/audit-immutable.test.ts` |
| Audit serialized append (advisory lock, no forks) | 40.4-40.6 | `services/audit.ts` | `tests/integration/audit-concurrency.test.ts`, Property 10 |
| RBAC matrix covering every route | 5, 38, 51.4-51.5 | `http/pipeline.ts` roles config | `tests/security/rbac-matrix.test.ts` |
| Blacklist enforcement across issuance/review/consent/upload/public verify | 32.5-32.9, 19.6 | `services/blacklist.ts` lookup used by `offer.ts`, `upload.ts`, `consent.ts` | `tests/integration/blacklist-enforcement.test.ts` |

## Deployment and Operations

- **Hosting**: Vercel (Next.js 16, Node runtime). **Database**: Neon Postgres in production via the `pg` driver (interactive transactions required for the audit advisory lock — `neon-http` is not used), pool size bounded by `DB_POOL_MAX` (default 5, Requirement 48.7). Migrations (`drizzle-kit`) run as a predeploy build step so pending migrations apply before the new deployment serves traffic (55.1).
- **Repository / account separation**: the repo is pushed to the GitHub account signed in to the user's browser, a different account from the local git identity. The remote is added with that account's HTTPS credentials; the local `git config` (`user.name`/`user.email`) is left untouched.
- **Environment variables** (validated at boot, `.env.example` is the only committed env file, 47.5): `DATABASE_URL`, `APP_URL`, `SIGNING_PRIVATE_KEY` (Ed25519, base64), `DOCUMENT_ENCRYPTION_KEY` (32-byte, base64), `GEMINI_API_KEY` (optional), `GEMINI_MODEL` (default `gemini-3.8-flash`), `K_THRESHOLD` (default 5, min 3), `CRON_SECRET`, `SEED_PASSWORD`, `DB_POOL_MAX` (default 5), `NODE_ENV`.
- **Health route**: `GET /api/health` reports app + DB availability only, no versions or hostnames (55.2).
- **Smoke script**: `scripts/smoke.ts <deployment-url>` checks health, security headers, public verification of the genuine sample letter, Transparency Dashboard, Public Blacklist, and a seeded login; exits non-zero and names the failed check on any failure (55.3-55.4).
- **Scheduled expiry**: Vercel Cron calls `POST /api/cron/expire-offers` with `CRON_SECRET`; the same logic also runs lazily on read (Requirement 13).

## Seed Plan (Requirement 54)

`src/server/db/seed.ts`, run with `npm run seed`, reads `SEED_PASSWORD` for every demo account and is idempotent (upsert by natural key; re-running leaves the same records — Property reference: seed idempotence is covered by an integration test, not a property test, per the prework analysis). It creates: 2 Platform_Admins; 1+ Institutions with 1 Placement_Coordinator each; 2 Verified_Organizations with approved HR_Users; 1 PENDING Organization; 1 Organization with an ACTIVE Blacklist_Entry; 5 Candidates; ~30 Offers spanning every Lifecycle_Status × Verification_Status combination that is reachable; PENDING_VERIFICATION Uploaded_Offers in both an org queue and the admin queue; 1 PENDING Consent_Request; 1 OPEN Appeal. Every seeded business action is written through the same services that production traffic uses, so each one also appends an Audit_Event and the seeded chain verifies OK (54.4). Three sample PDFs ship under `public/samples/`: a genuine letter matching a seeded Issued_Offer's Letter_Hash, a tampered copy with changed compensation (triggers `ISSUER_RECORD_MISMATCH`), and a scam letter from the blacklisted organization with payment-request and urgency phrasing (triggers `BLACKLISTED_ISSUER`) — uploading each as the seeded addressee candidate must reproduce VERIFIED, REJECTED, REJECTED respectively (54.5-54.6).

## Deliberately Not Built / Shortcuts

- **No outbound email / email-ownership verification** — stated as a Known Limitation in the README per the requirements; offers addressed to an email are linked to whichever account later registers with it (Introduction, Known Limitations).
- **No OCR** for scanned/image-only letters — they yield `MISSING_FIELDS` and route to manual review. `shortcut: text-layer PDFs only, upgrade if judges test with scanned letters`.
- **No real-time push** for notifications — they are created server-side and read on page load/poll, not delivered over a socket. `shortcut: no live badge updates across open tabs without a refresh, upgrade with Server-Sent Events if judged live-collaboration matters`.
- **No UI component library, state-management library or theme toggle** — native HTML + Tailwind utilities only, per steering; dark mode follows `prefers-color-scheme` with no in-app switch.
- **No horizontal multi-region / multi-tenant infrastructure** — a single Neon database and a single Vercel project, matching the single-deployment scope of the challenge.
- **No admin UI for editing audit metadata or risk-signal pattern lists** — pattern lists (payment-request phrases, urgency phrases, free-email domains) live in a documented source file, not an admin screen. `shortcut: redeploy to change patterns, upgrade to a DB-backed config table if the judging rubric requires runtime tuning`.
- **No native mobile app** — a responsive web app down to 320px width covers the accessibility requirement without a separate mobile build.
- **DNS TXT ownership check is advisory only** — the Platform_Admin always makes the final organization-verification decision, matching the stated Known Limitation.

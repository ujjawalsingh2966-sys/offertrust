# Security boundaries and control evidence

These are implemented controls with test evidence, not a security certification. [Validation scope](VALIDATION.md) and [remaining work](ROADMAP.md) qualify the claims.

## Trust boundaries

- Browser inputs, PDF text and AI output are untrusted. Strict request/output schemas reject unexpected fields.
- PostgreSQL sessions and authorization govern app roles. Firebase supplies mailbox verification, not app role assignment.
- Organization membership and verification scope issuance and review. Reviewer independence applies to governance decisions.
- Public verification uses a minimal response; compensation and candidate identity stay outside that contract.
- Authenticated uploads store encrypted document bytes; public hash verification sends only a digest.
- Provider extraction may transmit uploaded PDF data externally; see [configuration](CONFIGURATION.md).

## Controls to inspect

| Control                                 | Source                                                                                         | Evidence                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Password and session protection         | [Passwords](../src/server/security/password.ts), [sessions](../src/server/services/session.ts) | [Auth negative cases](../tests/security/auth-negative.test.ts)        |
| Route authorization and Origin checks   | [Route pipeline](../src/server/http/define-route.ts)                                           | [RBAC matrix](../tests/security/rbac-matrix.test.ts)                  |
| Production CSP and canonical navigation | [Proxy](../src/proxy.ts)                                                                       | [Header regressions](../tests/security/headers.test.ts)               |
| Encrypted document storage              | [AES-GCM](../src/server/security/crypto.ts)                                                    | [Crypto properties](../tests/unit/crypto.test.ts)                     |
| Signed PDF identity                     | [Ed25519](../src/server/security/signing.ts)                                                   | [Signature checks](../tests/unit/signing.test.ts)                     |
| Fail-closed public result               | [Verifier](../src/server/services/verify.ts)                                                   | [Review regressions](../tests/integration/review-regressions.test.ts) |
| Revocable field sharing                 | [Consent](../src/server/services/consent.ts)                                                   | [Consent negative cases](../tests/security/consent-negative.test.ts)  |
| Provider identity ownership             | [Firebase binding](../src/server/integrations/firebase-admin.ts)                               | [Identity regressions](../tests/unit/firebase-identity.test.ts)       |
| Bounded credential-based resend         | [Auth](../src/server/services/auth.ts)                                                         | [Recovery checks](../tests/integration/verification-recovery.test.ts) |
| Audit serialization and immutability    | [Audit service](../src/server/services/audit.ts)                                               | [PostgreSQL checks](../tests/postgres/audit.test.ts)                  |

## Consent and aggregates

Discovery is false for new candidates. Migration 0004 resets prior implicit defaults; candidates choose whether to opt in. Discovery permits the intended related-recruiter existence/count query and is separate from recipient/field-specific compensation grants. It is not a recipient-scoped existence grant. Granular existence-consent policy is a potential improvement.

Compensation grants have selected fields/offers, expiry, revocation and access records. Aggregate dashboards count distinct registered candidates, use one latest eligible contribution per person and suppress small groups. This is cohort suppression, not a claim of formal differential privacy.

## Integrity and governance limits

Required missing/invalid signatures return INTEGRITY_FAILED; restricted issuers return RESTRICTED. A valid signature identifies signed data, not a guarantee that every real-world employment statement is true. New signatures bind a key ID/version, retained public keys verify historical records, and revoked keys fail closed. Legacy mappings must be archived before replacing the old private key; [operator steps](SIGNING-KEY-HISTORY.md) are explicit. Production keys have not been rotated.

Audit triggers and chain/head validation resist mutation through normal database access. A privileged database operator with full system control is outside an absolute immutability guarantee; external signed checkpoints are planned. No public blockchain is implemented.

PDF/OCR limits reduce resource exposure; processing is not a full separate-process sandbox. Similarity/forensics and AI output are advisory. Runtime extraction reliability, legacy identity recovery and hosted provider checks remain explicit limitations.

## Legacy recovery and report privacy

POST /api/auth/recover-identity requires the correct active application's credentials plus a recent verified Google Firebase ID token checked with revocation enabled. It rejects custom-provider, stale/future or mismatched-mailbox proofs. A row lock preserves the existing mapping; a unique UID prevents sharing one mapping across accounts. Recovery records an audit event, creates no session, and does not claim earlier offers until normal verified login.

The report is returned only through existing owner/organization/admin detail or authorized review scopes. Candidate-owned issuer comparisons withhold another person's registered pay, and candidate-history similarity does not scan other people. Quotes and analysis metadata are private database fields, not separately encrypted JSON; PDF document bytes remain encrypted. Public verification and consent projections remain explicit whitelists. No broad cross-candidate similarity or full document sandbox is claimed.

The email-verification callback also requires the verified token UID to equal the application ID or the explicitly recovered mapping, checks revocation, and updates only active accounts. Matching email text alone cannot activate a different identity.

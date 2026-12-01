# Signing-key history and rotation

New issuance registers the current Ed25519 public key in signing_keys, stores its full SHA-256 SPKI fingerprint on the offer, and creates a version 2 signature. Private keys stay in server environment settings. Migration 0007 adds the public registry and offer metadata; it does not change production keys or bulk-update existing offers.

## Verification semantics

- ACTIVE: permitted for new issuance and existing verification.
- RETIRED: verifies existing records; cannot issue new records.
- REVOKED: public verification returns KEY_REVOKED. This is terminal through the operator service.
- Unknown, missing or substituted key material fails closed. Verification never silently falls back to the current private key when a record names a registry key.
- Older version 1 records without key IDs retain the current-key compatibility path. Archive their verified mappings before replacing that key.

GET /api/public-keys returns a bounded public-only list. Use ?id=<full fingerprint> for a historical key lookup. GET /api/public-key retains the existing current-key PEM response. Neither endpoint exports a private key, candidate data or compensation. Candidate-owned/organization-scoped offer details show the registered key status; registry offer status is historical and does not override revocation.

## Signature encoding

All signatures use Ed25519 over UTF-8 JSON array bytes. Version 1 uses [offerCode, letterHash, organizationId, issueDate]. Version 2 uses ["OfferTrust:signature:v2", keyId, offerCode, letterHash, organizationId, issueDate]. The date is the issuance calendar date in India. The version and key ID must be read with the record; a key-only PEM export is not a detached signature package. The current UI does not export a complete offline signature package.

## Operator sequence

Use an isolated staging database to rehearse first. These commands are explicit trusted-operator database actions, not actions performed automatically by a deploy. Provide DATABASE_URL and the existing SIGNING_PRIVATE_KEY securely through the operator environment; never put secrets in command arguments or chat.

1. With the old key still configured, run `npm run keys:manage -- archive`. The bounded migration checks each legacy signature against that public key before assigning its ID, preserving version 1. Changes are audited. It processes at most ten thousand rows per run; repeat if needed. Nonzero remaining counts exit unsuccessfully and require investigation. Do not rotate while valid old records remain unattributed.
2. Retain the archived public record and backup/recovery material. Configure the new private key through the hosting secret settings and deploy. Its public key is registered by the first successful issuance.
3. Validate both an old file and a newly issued file using authorized fictional identities. Then run `npm run keys:manage -- retire OLD_KEY_ID` from the trusted operator environment.
4. If compromised, use `npm run keys:manage -- revoke KEY_ID`. Revoking the configured current key intentionally stops issuance until a different active key is configured. Do not revoke a live key as a test.

The service serializes status transitions, audits them and does not restore revoked keys. Database superuser tampering remains outside an absolute trust guarantee; independent external checkpoints remain open work. This release uses platform signing keys, not per-company custody or hardware-backed signing.

## Evidence

[Signing-key integration tests](../tests/integration/signing-key-history.test.ts) cover legacy archive, key rotation, retired/revoked states, wrong key IDs, unknown keys, substituted public material and public-safe export. Existing issuance and public-response privacy tests are retained. Actual production key rotation has not been performed.

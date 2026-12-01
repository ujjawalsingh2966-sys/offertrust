# Reviewer guide

OfferTrust connects issuer-generated records, candidate-submitted documents, consent-controlled employer access, placement aggregates and evidence-led fraud review.

Start with the [README](../README.md), [demo guide](DEMO.md), and [dated validation evidence](VALIDATION.md). The full requirement-to-file/test matrix remains in the README and maps to the repository specification at [requirements.md](../.kiro/specs/offertrust-portal/requirements.md). Implementation and test existence alone do not certify a hosted integration.

## Requirement to observable evidence

| Requirement                 | Implementation                                                                                              | How to assess                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Official issuer records     | [Issuance](../src/server/services/offers.ts), [PDF generation](../src/server/integrations/letter-pdf.ts)    | Approved HR issues a letter; download and hash those exact PDF bytes.                           |
| Document authenticity       | [Public verifier](../src/server/services/verify.ts), [signatures](../src/server/security/signing.ts)        | Check genuine versus altered files; invalid required signatures return INTEGRITY_FAILED.        |
| Candidate upload and review | [Ingestion](../src/server/services/upload.ts), [review](../src/server/services/verification.ts)             | Upload a fictional unregistered letter; observe advisory fields and authorized review queue.    |
| Offer lifecycle             | [Lifecycle rules](../src/server/domain/lifecycle.ts)                                                        | Accept or decline an allowed offer; confirm reload/history and denied invalid transitions.      |
| Compensation privacy        | [Consent service](../src/server/services/consent.ts)                                                        | Grant selected fields to one HR, revoke, then perform a fresh read from that HR.                |
| Organization membership     | [Membership](../src/server/services/membership.ts), [organizations](../src/server/services/organization.ts) | Pending or unrelated HR cannot issue/review as an approved organization member.                 |
| Coordinator transparency    | [Aggregates](../src/server/services/transparency.ts), [dashboards](../src/server/services/dashboards.ts)    | One candidate with many offers must not satisfy the distinct-person threshold.                  |
| Fraud and due process       | [Cases](../src/server/services/fraud.ts), [restrictions/appeals](../src/server/services/blacklist.ts)       | Submit evidence, record a reasoned decision and resolve an appeal independently.                |
| Accountability              | [Audit](../src/server/services/audit.ts), [PostgreSQL regression](../tests/postgres/audit.test.ts)          | Check the chain/head and rejection of event mutation; inspect concurrency/rollback evidence.    |
| Resilient extraction        | [Gemini](../src/server/integrations/gemini-extractor.ts), [OCR](../src/server/integrations/ocr.ts)          | Distinguish source labels; missing provider or failed extraction keeps manual review available. |

## Short assessment journey

Use the disposable database described in [DEMO.md](DEMO.md). Run roles in separate browser sessions.

1. Public visitor checks the genuine sample and then an altered PDF. A code-only lookup identifies a registry record; a hash binds the result to exact bytes.
2. Approved issuer generates a new signed PDF; the candidate sees its real persisted offer.
3. Candidate upload enters review, with deterministic mismatch/risk reasons. AI does not grant authenticity.
4. Another HR requests compensation; candidate approves only selected fields. Revocation denies the next access.
5. Admin reviews evidence and records a restriction. A different authorized admin resolves the appeal.
6. Coordinator sees only the institution scope and permitted aggregates. Admin verifies the audit chain.

Expected outcomes depend on the fictional fixtures and verified role setup. A live deployment must not be seeded/reset to reproduce this story.

## Engineering differentiators

- Actual generated PDF bytes are hashed and signed with Ed25519.
- Public file verification sends the browser-computed hash, while authenticated document intake stores encrypted bytes.
- Relational services connect issuance, review, lifecycle, consent and governance.
- Database-backed rate counters and audit serialization support multiple application instances.
- Aggregates count distinct registered candidates and choose one latest eligible contribution.
- Invalid signatures and restricted issuers cannot produce an unqualified positive public status.

These are inspectable design choices, not a claim that every competitor lacks them or that the project has achieved a particular rank.

## Limits reviewers should retain

[VALIDATION.md](VALIDATION.md) records CI scope. [ROADMAP.md](ROADMAP.md) lists unfinished work. Live Gemini output, hosted scanned-PDF recognition and legacy Firebase recovery are not certified by mocked provider tests or a green build. The code uses a single signing key; no external blockchain or certification is claimed.

## Private document analysis

Candidate offer detail and authorized review queues now include the persisted evidence report: original extracted values, located native-PDF quotes/pages, pay-period reconciliation and candidate-owned issuer-field differences. OCR quotes deliberately omit unconfirmed page numbers. AI fields that cannot be located are marked unlocated. Public verification and consent-shared payloads do not include the report.

Similarity is advisory and bounded to the latest twenty reports in the same candidate's history. A re-save can flag similarity while remaining pending human review. It neither proves fraud nor reveals another candidate's text, compensation or record ID. Extraction provenance records fresh/cached AI versus rules and bounded fallback reasons.

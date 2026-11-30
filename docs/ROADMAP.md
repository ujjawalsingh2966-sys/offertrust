# Remaining work and acceptance criteria

These items are planned or awaiting validation. Listing them does not imply implementation has started or that a leaderboard outcome is guaranteed.

| Priority | Gap                                    | Done when                                                                                                              |
| -------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| P0       | Legacy Firebase UID recovery           | A proven mailbox owner safely recovers an old mapping; unrelated identities and outages remain denied.                 |
| P0       | Hosted activation and model validation | Authorized test mailbox delivery succeeds; a fresh fictional PDF records real AI output and safe fallback behavior.    |
| P0       | Real scanned-PDF recognition           | Image-only fixture yields expected text/fields on hosting, with timeout/resource cleanup verified.                     |
| P1       | PostgreSQL upload race coverage        | Concurrent same-candidate requests on separate connections return one receipt without orphan storage.                  |
| P1       | Evidence-backed field report           | Each extracted claim has a validated page/source quote, issuer comparison and reviewer explanation.                    |
| P1       | Compensation reconciliation            | Monthly/annual pay, fixed/variable, one-time bonus and multi-year equity are normalized with explicit unknowns.        |
| P1       | Context-aware near duplicates          | Exact hash, normalized text and bounded similarity identify review signals without treating shared templates as fraud. |
| P2       | Versioned signing keys                 | Records retain key IDs and old public keys; active, retired and revoked keys have tested semantics.                    |
| P2       | External audit checkpoints             | Private-data-free signed checkpoints detect later rewriting relative to an independently retained head.                |
| P2       | Private EML intake                     | Bounded evidence upload, storage and reviewer UI are connected; supplied headers remain untrusted evidence.            |
| P2       | Scoped existence consent               | Recipient/purpose expiry and revocation explicitly govern existence/count disclosure if adopted.                       |
| P2       | Reproducible adversarial corpus        | Fictional labeled samples publish observed outcomes, false flags, extraction errors and latency.                       |

## Benchmark design

Include native genuine, re-saved genuine, image-only, altered-pay, wrong-recipient, fee-demand, prompt-injection, expired/restricted, bad-signature and legitimate shared-template samples. Separate deterministic development fixtures from any holdout. Report actual counts and mistakes rather than an invented accuracy percentage.

## Execution and release

Inspect current main, competitor snapshots and actual judge requirements before prioritizing. Implement meaningful acceptance checks in isolated environments; preserve existing trust invariants. Keep code, README, capability status and validation evidence synchronized on main. Do not weaken production authentication or reseed live data for a demo.

The next implementation pass is scheduled for 1 December 2026 at 07:00 IST. The schedule is an execution request, not evidence that these items are complete.

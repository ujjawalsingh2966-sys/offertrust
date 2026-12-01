# Remaining work and acceptance criteria

The first implementation pass is recorded in [FEATURE-VALIDATION.md](FEATURE-VALIDATION.md). The items below describe remaining acceptance work, not a promised leaderboard outcome.

| Priority | Gap                                               | Done when                                                                                                                                            |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Recovery provider rollout and non-Google recovery | Google proof recovery is implemented. Validate its provider/domain setup; other mailbox providers still need a safe workflow.                        |
| P0       | Hosted activation and model validation            | Authorized test mailbox delivery succeeds; a fresh fictional PDF records real AI output and safe fallback behavior.                                  |
| P0       | Real scanned-PDF recognition                      | Image-only fixture yields expected text/fields on hosting, with timeout/resource cleanup verified.                                                   |
| P1       | PostgreSQL upload race validation                 | A distinct-connection regression is added; require a green PostgreSQL CI job before claiming its result.                                             |
| P1       | Broader evidence extraction coverage              | Private reports are implemented; broaden parsing formats. Missing quotes stay unlocated and OCR page numbers stay unknown.                           |
| P1       | Broader compensation formats                      | Explicit monthly/annual components, one-time bonus and multi-year equity are supported; expand ambiguous/tabular cases.                              |
| P1       | Broader near-duplicate coverage                   | Candidate-local screening is implemented. Cross-candidate matching and issuer context need a separate privacy design.                                |
| P2       | Signing-key rotation rollout                      | Versioned issuance/history and terminal revocation are implemented/tested; rehearse and validate an operator rotation before production key changes. |
| P2       | External audit checkpoints                        | Private-data-free signed checkpoints detect later rewriting relative to an independently retained head.                                              |
| P2       | Private EML intake                                | Bounded evidence upload, storage and reviewer UI are connected; supplied headers remain untrusted evidence.                                          |
| P2       | Scoped existence consent                          | Recipient/purpose expiry and revocation explicitly govern existence/count disclosure if adopted.                                                     |
| P2       | Independent adversarial holdout                   | A small deterministic fictional development corpus is recorded; an independent holdout and real extraction/false-flag measurements remain.           |

## Benchmark design

Include native genuine, re-saved genuine, image-only, altered-pay, wrong-recipient, fee-demand, prompt-injection, expired/restricted, bad-signature and legitimate shared-template samples. Separate deterministic development fixtures from any holdout. Report actual counts and mistakes rather than an invented accuracy percentage.

## Execution and release

Inspect current main, competitor snapshots and actual judge requirements before prioritizing. Implement meaningful acceptance checks in isolated environments; preserve existing trust invariants. Keep code, README, capability status and validation evidence synchronized on main. Do not weaken production authentication or reseed live data for a demo.

Implementation started on 1 December 2026. Completed features, actual checks and remaining hosted-provider limits are recorded separately; an uncompleted item remains open.

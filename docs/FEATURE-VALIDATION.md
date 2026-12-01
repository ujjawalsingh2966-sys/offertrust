# Document analysis and identity recovery

Implemented on 1 December 2026. This record describes the new code and its local checks; hosted integration checks remain separately scoped.

## Connected features

- Uploads persist a private analysis report. Candidate offer detail and authorized review queues display it.
- Located fields include exact extracted-text quotes and native PDF page numbers. AI values without matching source text remain unlocated. OCR quotes do not invent page numbers.
- Issuer comparisons show only records addressed to the same candidate. A copied code cannot expose another person's registered compensation.
- Compensation separates stated CTC, fixed, variable, equity and one-time joining bonus. Explicit monthly values annualize; an explicit multi-year equity grant is divided over its stated years. Unknown periods and amounts remain unknown; a difference asks for issuer clarification.
- Similarity uses normalized text and bounded hashed shingles over at most twenty recent reports for the same candidate. It is advisory, does not scan other candidates, and does not auto-reject legitimate re-saves/templates.
- Extraction provenance records rules/AI, cache reuse, model and bounded fallback reason. Raw provider errors and secrets do not enter the report.
- Legacy recovery accepts application credentials plus a fresh verified Google Firebase login checked for revocation and disabled state. It creates a unique binding and audit event, not a session. The optional Google UI defaults off until provider/domain setup is validated. Other providers still need recovery support.

## Local checks

A generated image-only fictional PDF contained no native text. Real Tesseract recognized its known company and CTC, returning 82 characters in 10,212 ms in this workspace. This is a small local recognition check, not an OCR accuracy benchmark or hosted packaging certification. Reproduce with `npm run validate:ocr`.

The signing-key follow-up full Vitest run passed 564 checks across 74 files, with 93.10 percent server line coverage and 82.85 percent server branch coverage. TypeScript, lint and production build passed locally. The fictional development corpus matched all ten expected behaviors in its isolated memory database. These are local results; CI remains authoritative for the pushed commit.

Regression coverage includes fabricated AI values without quotes, native page location, unknown periods, monthly/equity math, legitimate resaves, short generic text, report access isolation, copied-code salary privacy, wrong application password, invalid ownership proof, duplicate provider binding and stale/custom-provider recovery rejection. The PostgreSQL suite adds a true distinct-connection upload race test; inspect its CI outcome before claiming that new check passed on PostgreSQL.

## Migrations and rollout

0005 adds nullable offers.analysis_report. 0006 adds a unique nullable users.firebase_uid. Old records remain valid and are not automatically backfilled. Existing encryption/signing keys and live users are preserved. Google provider enablement and NEXT_PUBLIC_FIREBASE_RECOVERY_GOOGLE_ENABLED are operator prerequisites; no provider settings are changed by this commit.

## Still unverified or incomplete

The local process does not have the Sensitive Vercel Production Gemini key. No real Gemini extraction result is claimed. A configured key, healthy app or mocked provider test does not prove a live model call. `npm run validate:gemini` is an explicit operator probe using a generated fictional PDF if a key is securely available to that process.

Hosted new-user email delivery, Google recovery, OCR worker/language packaging and fresh/cached model extraction require authorized fictional/test identities. Cross-candidate near duplicates, broader tabular pay parsing, EML intake, external checkpoints and an independent adversarial benchmark remain open. Reports are private JSON database fields, not separately encrypted JSON; PDF bytes remain encrypted.

## Competitor snapshot check

Latest public commit heads were checked on 1 December 2026 before this implementation. All nine matched the earlier reviewed snapshots: Jay 9b559a9, Neeraj 9f91ca9, Hemant 91bb5ca, OfferVault a313f84, Anamika e947ff0, Shashank d64cba7, Shwet e80cd38, Aadarsh 6c12b23 and HIRLY a4a76b9. Harshit source remains unknown. The comparison informed priorities; no leaderboard score or competitor superiority is inferred from these heads.

## CI release evidence

[Run 46596768854](https://github.com/ujjawalsingh2966-sys/offertrust/actions/runs/46596768854) passed all six jobs on source 44c842a, including the distinct-connection PostgreSQL upload regression and browser E2E. A follow-up guard additionally requires a matching application/recovered UID and an active account on the email-verification callback, with revocation checking. The follow-up source 6356273 passed all six jobs in [run 46597159404](https://github.com/ujjawalsingh2966-sys/offertrust/actions/runs/46597159404). Signing-key/corpus follow-up CI must be checked on its own commit.

## Signing-key and corpus follow-up

Versioned signing/key IDs, retained public registry, retired/revoked states and guarded legacy attribution are implemented. [Operator steps](SIGNING-KEY-HISTORY.md) preserve existing keys and require explicit rotation; no production key has been changed. The [fictional development corpus](benchmarks/README.md) records observed synthetic behaviors in an isolated memory database. Broader independent holdout validation and a complete offline signature package remain open.

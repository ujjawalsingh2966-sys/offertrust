# Fictional development corpus

[Recorded outcomes](fictional-development.json) come from the checked-in [runner](../../scripts/benchmark-fictional.ts). Run `npm run benchmark:fictional` to reproduce the behaviors. For clean JSON output use `node --import tsx scripts/benchmark-fictional.ts`.

Every run creates a new in-memory PGlite database, fictional identities and fresh throwaway signing/encryption keys. It never reads a deployment database. No live Gemini request is made: one case deliberately uses a provider double that throws. The fixed scenario date is 1 December 2026 for reproducible expiry semantics.

The small deterministic corpus checks an issuer-generated exact file, changed bytes with a registered code, another candidate's exact copy, an altered-code upload, a pending unregistered letter, a legitimate re-save, provider fallback, unknown pay periods, invalid signatures and revoked signing keys. The output records expected/observed behavior and per-case local elapsed time.

This is a development regression corpus, not a blinded holdout, extraction-accuracy study, production latency measurement or a claim that all forgeries are detected. Real scanned-file recognition is exercised separately by `npm run validate:ocr`. Actual model and hosted-account runs still require authorized test identities and provider configuration.

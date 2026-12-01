# OfferTrust demo guide

Use fictional fixtures in a disposable local database, or use the **Evaluator demo launchpad** on `/` and the role quick-fill buttons on `/login` on the live evaluation deployment (`https://offertrust-dinubihar.vercel.app`). Never wipe real user records or treat fictional `.example` / `.demo` addresses as deliverable mailboxes.

For the browser-test fixture setup, use the exact guarded path and placeholder keys from [playwright.config.ts](../playwright.config.ts). Run `npm run seed:e2e` only with DATABASE_URL set to `pglite://./.data/e2e`; it deletes that disposable directory, migrates/seeds it, and marks only its fictional users verified/discoverable. Ordinary `npm run seed` does not apply that verification override.

Production role registration for real users requires Firebase email verification. The pre-seeded synthetic `.example` and `.demo` accounts on the live evaluation portal are marked verified and configured with `Demo@12345!` so evaluators can test every role directly; never reuse demo passwords for real accounts. See [configuration](CONFIGURATION.md) and [validation limits](VALIDATION.md).

- Password for every account: `SEED_PASSWORD` if set, otherwise `Demo@12345!` (local and CI only).
- With `NODE_ENV=production` the seed refuses to run unless `SEED_PASSWORD` is set. Never reuse the demo password on a real deployment.

## Accounts

| Role                  | Email                                | Notes                                                    |
| --------------------- | ------------------------------------ | -------------------------------------------------------- |
| PLATFORM_ADMIN        | `admin@offertrust.demo`              | Decided the blacklist reports                            |
| PLATFORM_ADMIN        | `admin2@offertrust.demo`             | Second admin (four-eyes on reports and appeals)          |
| PLACEMENT_COORDINATOR | `coordinator@demo-institute.example` | Sees only Demo Institute students                        |
| COMPANY_ADMIN         | `companyadmin@acme.example`          | Acme Technologies (verified)                             |
| HR (approved)         | `hr@acme.example`                    | Acme; has a pending upload and a pending consent request |
| HR (pending approval) | `newhr@acme.example`                 | Acme; waiting for the company admin                      |
| HR                    | `hr@globex.example`                  | Globex Systems (verified)                                |
| COMPANY_ADMIN         | `admin@initech.example`              | Initech Labs, organization still PENDING                 |
| HR                    | `recruiter@quickhire.example`        | QuickHire Careers, blacklisted scam organization         |
| HR                    | `scammer@fakejobs.example`           | Blacklisted HR with an open appeal                       |
| CANDIDATE             | `asha@students.example`              | Holds the genuine sample letter and a Globex offer       |
| CANDIDATE             | `ravi@students.example`              | Has an active consent grant to Globex                    |
| CANDIDATE             | `meera@students.example`             | Reported QuickHire and the scammer                       |
| CANDIDATE             | `kabir@students.example`             | Blacklisted candidate                                    |
| CANDIDATE             | `nisha@students.example`             | Two pending uploads                                      |
| CANDIDATE             | `student@sample-college.example`     | Sample College: proves coordinator scoping               |

Institutions: Demo Institute of Technology, Sample College of Engineering.

## What to click

1. **Public check (no login).** Open `/verify` (or `/verify/OT-2025-7K3M-Q9XA`), click **Fill sample OT-2025-7K3M-Q9XA** to inspect the registered record, or pick `fixtures/genuine.pdf`: VERIFIED with a valid signature. Pick `fixtures/tampered.pdf`: not verified (same code, different bytes). The file is hashed in the browser and never uploaded.
2. **One-click evaluator login.** On `/`, click **Sign in as Candidate**, **Sign in as HR**, **Sign in as Company Admin**, **Sign in as Coordinator**, or **Sign in as Platform Admin** in the Evaluator demo launchpad (or click any role preset on `/login`).
3. **Transparency and blacklist.** `/transparency` demonstrates both aggregate publishing and k-anonymity suppression: seeded `Acme Technologies / Software Engineer` and `Globex Systems / Software Engineer` show aggregate medians and pay bands (>= 5 distinct registered candidates, one latest verified offer per candidate), while `Acme Technologies / Data Analyst` (5 offers, only 1 registered candidate) and smaller groups stay suppressed as `"Not enough data"`. (These are disposable fixture outcomes; do not reseed a live deployment to obtain them.) `/blacklist` lists QuickHire (organization), the scammer (HR, under appeal) and Kabir (candidate, masked).
4. **Candidate.** Log in as `asha@students.example`: My offers. Accept the Globex offer. Open `/candidate/upload`, upload `fixtures/scam.pdf`: rejected with reasons (unknown portal code; the issuer-record mismatch is the decisive rejection reason). `/candidate/consent` shows the pending Acme request: approve only some fields and offers, then revoke.
5. **HR.** Log in as `hr@acme.example`: issue an offer at `/hr/issue` (the letter PDF is generated and signed), review the pending upload at `/hr/review`, request consent at `/hr/consent`. After the candidate revokes, the next read is refused.
6. **Company admin.** `companyadmin@acme.example` approves `newhr@acme.example` at `/company/members`.
7. **Coordinator.** `coordinator@demo-institute.example` sees aggregate placement figures for Demo Institute only.
8. **Profile and privacy.** Open /settings to edit your name and academic profile, and explicitly opt in to discovery by related recruiters if desired. New accounts default to private; the disposable E2E seed opts its fixtures in for known-candidate scenarios. Existing compensation grants can be revoked on the consent page.
9. **Platform admin.** `admin@offertrust.demo`: organization applications (Initech), the unrouted upload in the review queue, fraud reports, the open appeal (resolve it as `admin2@offertrust.demo`, since an admin cannot resolve their own entry), users, and the audit log with chain verification.

## Sample files (`fixtures/`, regenerate with `npx tsx scripts/make-samples.ts`)

| File           | Expected result                                                             |
| -------------- | --------------------------------------------------------------------------- |
| `genuine.pdf`  | VERIFIED. Seeded as an issued Acme offer to asha (code `OT-2025-7K3M-Q9XA`) |
| `tampered.pdf` | Same code, altered amounts: not verified / hash mismatch                    |
| `scam.pdf`     | Rejected / high risk: unknown portal code; issuer-record mismatch           |

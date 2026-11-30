# Requirements Document

## Introduction

OfferTrust is a web portal where candidates (students), HR professionals, companies, placement coordinators and platform administrators issue, upload, verify and access recruitment offer information.

The portal verifies offers in two directions. HR professionals of verified organizations issue signed official letters that carry a unique public offer code. Candidates upload letters they received, and the portal checks each letter against issued records, other uploads, deterministic fraud signals and the blacklist before routing the letter to the claimed organization for review. Verified compensation reaches HR only through candidate consent that is enforced in the data query and can be revoked at any time. Fraud reports are investigated before any blacklisting, only the affected subject can appeal a blacklist entry, and every security-relevant action is written to a tamper-evident audit trail. Public pages show only verification results and k-anonymous aggregate statistics, never confidential data.

This document is the source of truth for the scope of the "OfferTrust – A Transparent and Verified Recruitment Offer Portal" challenge. The final section traces every challenge checklist item to the requirements that cover it.

### Technology and Operational Constraints

- Application: Next.js 16 App Router with TypeScript in strict mode, deployed on Vercel.
- Database: PostgreSQL (Neon in production, PGlite for local development and automated tests), accessed through Drizzle ORM with versioned migrations.
- AI: Google Gemini through the `@google/genai` SDK, used only for advisory field extraction, with a deterministic rule-based fallback.
- Vercel limits request bodies to 4.5 MB, so offer-letter uploads are capped at 4 MB.
- The repository will be pushed to the GitHub account that is signed in to the user's browser, which differs from the local git identity. Push and deployment steps use that account's remote credentials and leave the local git identity configuration unchanged.
- Platform admin accounts are created only by the seed script or by bootstrap environment variables.
- Deadline: 30 November 2026, 17:00 IST. An AI evaluator scores Code Quality and Problem Statement Alignment (high weight), Security and Efficiency (medium), Testing and Accessibility (low).

### Known Limitations (to be stated in the README)

- The portal has no outbound email provider, so ownership of a registered email address is not verified. Offers issued to an email address are linked to whichever Candidate account registers with that address.
- Text is extracted only from PDFs that contain a text layer. Scanned image-only letters produce a MISSING_FIELDS signal and go to manual review; OCR of images is out of scope.
- The DNS TXT ownership check for organizations is an advisory signal. The platform admin makes the verification decision.
- The public verification page can confirm only letters known to the portal (issued through the portal, or uploaded and reviewed).

## Glossary

### Roles and actors

- **Visitor**: A person using the portal without an authenticated session.
- **Candidate**: A user with role CANDIDATE (a student or job seeker) linked to exactly one Institution.
- **Company_Admin**: A user with role COMPANY_ADMIN who administers exactly one Organization.
- **HR_User**: A user with role HR who belongs to exactly one Organization through an HR_Membership.
- **Approved_HR_User**: An HR_User whose HR_Membership is APPROVED and whose Organization is a Verified_Organization.
- **Placement_Coordinator**: A user with role PLACEMENT_COORDINATOR scoped to exactly one Institution.
- **Platform_Admin**: A user with role PLATFORM_ADMIN who operates the platform.
- **Privileged_Role**: The role PLACEMENT_COORDINATOR or PLATFORM_ADMIN.

### Domain entities

- **Institution**: A college or university that a Candidate selects at registration.
- **Organization**: A company record with legal name, email domain, optional website and verification status PENDING, VERIFIED or REJECTED.
- **Verified_Organization**: An Organization with verification status VERIFIED.
- **HR_Membership**: The link between an HR_User and an Organization, with status PENDING, APPROVED or REVOKED.
- **Offer**: A recruitment offer record with Offer_Organization, Candidate (or candidate email for a recipient without an account), role title, Compensation_Fields, joining date, valid-until date, Offer_Code, Lifecycle_Status, Verification_Status, lifecycle history and source ISSUED or UPLOADED.
- **Issued_Offer**: An Offer with source ISSUED, created by an Approved_HR_User through the portal.
- **Uploaded_Offer**: An Offer with source UPLOADED, created from an Offer_Upload that did not match an Issued_Offer of the same Candidate.
- **Offer_Upload**: A Candidate's submission of an offer-letter PDF, with its Letter_Hash, Extraction_Result, Risk_Signals and outcome.
- **Offer_Organization**: For an Issued_Offer, the issuing Organization. For an Uploaded_Offer, the Verified_Organization to whose Verification_Queue the Uploaded_Offer is routed (none while the Uploaded_Offer is in the platform admin queue or REJECTED at upload).
- **Held_Offer**: An Offer with Verification_Status VERIFIED and Lifecycle_Status OFFERED or ACCEPTED.
- **Compensation_Fields**: CTC, Fixed and Variable, each an annual amount in Indian Rupees stored as a non-negative integer.
- **Offer_Code**: The public unique identifier of an Offer in the format `OT-YYYY-XXXX-XXXX`, where YYYY is the issue year and each X is a character of the Crockford Base32 alphabet (0-9 and A-Z without I, L, O, U).
- **Verify_URL**: The URL `<APP_URL>/verify/<Offer_Code>` printed on every official letter.
- **Letter_Hash**: The lowercase hexadecimal SHA-256 digest of the exact bytes of an offer-letter file.
- **Offer_Fingerprint**: A SHA-256 digest over the issuing Organization identifier, the lower-cased candidate email, the Normalized_Role, the CTC and the joining date of an Offer.
- **Normalized_Role**: A role title converted to lower case, trimmed, with internal whitespace collapsed to single spaces.
- **Signing_Key**: The Ed25519 key pair used to sign official letters. The private key is supplied through an environment variable.
- **Verification_Status**: Exactly one of VERIFIED, PENDING_VERIFICATION, REJECTED or EXPIRED.
- **Lifecycle_Status**: Exactly one of OFFERED, ACCEPTED, DECLINED, WITHDRAWN or JOINED.
- **Risk_Signal**: A record with a code, a severity (CRITICAL, HIGH or MEDIUM) and a plain-language explanation, produced by the Risk_Analyzer.
- **Extraction_Result**: The structured fields extracted from an offer letter (company name, issuer email addresses, role title, Compensation_Fields, joining date, candidate name, referenced Offer_Code, advisory notes) together with the source AI (with model name) or RULES.
- **Free_Email_Domain_List**: The documented list of public email provider domains, for example gmail.com, yahoo.com, outlook.com and hotmail.com.
- **Verification_Queue**: The list of PENDING_VERIFICATION Uploaded_Offers routed either to one Verified_Organization or to the platform admin queue.
- **Shareable_Field**: One of company, role, ctc, fixed, variable, lifecycle_status, verification_status.
- **Discoverable_Setting**: A Candidate privacy setting with value ON or OFF (default ON) that controls whether the Other_Offer_Check returns a count.
- **Consent_Request**: A request from an Approved_HR_User to a Candidate naming Shareable_Fields, a purpose text and an expiry date, with status PENDING, APPROVED, DENIED or EXPIRED.
- **Consent_Grant**: A Candidate's approval of a Consent_Request naming a subset of the Candidate's VERIFIED Offers and a subset of the requested Shareable_Fields, with status ACTIVE or REVOKED and the expiry of the Consent_Request.
- **Other_Offer_Check**: The HR function that reports whether a Related_Candidate holds Held_Offers from other Organizations.
- **Related_Candidate**: For an HR_User, a Candidate linked to at least one Offer whose Offer_Organization is the HR_User's Organization.
- **Access_Log_Entry**: A record of one HR read of Candidate offer data, with outcome GRANTED or DENIED.
- **Notification**: An in-app message for one recipient user, with state read or unread.
- **Fraud_Report**: A report about a subject of type OFFER, ORGANIZATION, HR_USER or CANDIDATE_USER, with status OPEN, UNDER_INVESTIGATION, SUBSTANTIATED or DISMISSED.
- **Evidence_File**: A PDF, PNG or JPEG file of at most 2,097,152 bytes attached to a Fraud_Report or an Appeal.
- **Blacklist_Entry**: A record that flags an Organization, HR_User or Candidate, created from a SUBSTANTIATED Fraud_Report, with status ACTIVE, UNDER_APPEAL or OVERTURNED.
- **Enforced_Blacklist_Entry**: A Blacklist_Entry with status ACTIVE or UNDER_APPEAL.
- **Blacklist_Subject**: The account entitled to appeal a Blacklist_Entry: the targeted HR_User or Candidate, or the Company_Admin of a targeted Organization.
- **Appeal**: A request by the Blacklist_Subject to reverse a Blacklist_Entry, with status OPEN, UPHELD or OVERTURNED.
- **K_Threshold**: The minimum group size for publishing compensation statistics, configured through an environment variable, default 5, minimum allowed value 3.
- **Audit_Event**: An append-only record of a security-relevant action with sequence number, timestamp, actor, action, target, metadata, previous hash and event hash.
- **Chain_Head_Hash**: The event hash of the Audit_Event with the highest sequence number.
- **Confidential_Data**: Email addresses, candidate names, candidate identifiers, individual Compensation_Fields, letter files, Evidence_Files, investigation notes and reporter identities.
- **State_Changing_Request**: An HTTP request with method POST, PUT, PATCH or DELETE, including Next.js Server Action invocations.
- **Error_Code**: One of VALIDATION_ERROR (HTTP 400), UNAUTHENTICATED (401), FORBIDDEN (403), NOT_FOUND (404), CONFLICT (409), PAYLOAD_TOO_LARGE (413) or RATE_LIMITED (429).
- **Session**: A database-backed login session identified by an opaque random token, of which only the SHA-256 digest is stored.
- **IST**: India Standard Time (Asia/Kolkata), used for all date comparisons.

### System components

- **OfferTrust_Portal**: The complete web application, including pages, Server Actions, route handlers and database.
- **Auth_Service**: The component that handles registration, login, logout, Sessions and account status.
- **Access_Control**: The component that authorizes each request by role, membership, ownership and Organization or Institution scope.
- **Input_Validator**: The component that validates request payloads against strict schemas.
- **Organization_Service**: The component that manages Organizations, DNS checks and HR_Memberships.
- **Offer_Service**: The component that manages Offer issuance, lifecycle transitions and expiry.
- **Letter_Generator**: The component that renders official offer-letter PDFs.
- **Signing_Service**: The component that signs and verifies letter payloads with the Signing_Key.
- **Verification_Engine**: The component that processes Offer_Uploads and review decisions and sets Verification_Status.
- **Risk_Analyzer**: The deterministic component that computes Risk_Signals.
- **AI_Extractor**: The component that requests advisory field extraction from Gemini.
- **Rule_Extractor**: The deterministic component that extracts fields from letter text with documented patterns.
- **Public_Verify_Page**: The unauthenticated page and API for checking a letter file or an Offer_Code.
- **Consent_Service**: The component that manages Discoverable_Settings, Other_Offer_Checks, Consent_Requests, Consent_Grants and Access_Log_Entries.
- **Notification_Service**: The component that creates and serves Notifications.
- **Fraud_Service**: The component that manages Fraud_Reports and investigations.
- **Blacklist_Service**: The component that manages Blacklist_Entries, enforcement and Appeals.
- **Public_Blacklist_Page**: The unauthenticated page that lists Enforced_Blacklist_Entries.
- **Transparency_Dashboard**: The unauthenticated page with aggregate offer, fraud and audit statistics.
- **Compare_Page**: The Candidate page that compares the Candidate's own VERIFIED Offers.
- **Coordinator_Dashboard**: The Placement_Coordinator page scoped to one Institution.
- **Admin_Dashboard**: The Platform_Admin page with review queues and administration functions.
- **Audit_Log**: The append-only, hash-chained table of Audit_Events and the code that appends to the table.
- **Chain_Verifier**: The admin route and command-line script that recompute and check the Audit_Log hash chain.
- **Rate_Limiter**: The database-backed component that counts requests per key and time window.
- **Document_Store**: The component that encrypts, stores, decrypts and serves offer letters and Evidence_Files.
- **Test_Suite**: The automated unit, integration, property-based, security, end-to-end and accessibility tests.
- **CI_Pipeline**: The GitHub Actions workflow of the repository.
- **README**: The top-level README.md file of the repository.
- **Seed_Script**: The script that loads demonstration data.
- **Smoke_Script**: The script that checks a deployed instance end to end.

## Requirements

### Requirement 1: Candidate Registration and Profile

**User Story:** As a candidate, I want to register with my institution and keep a profile, so that I can upload and track my offers.

#### Acceptance Criteria

1. WHEN a Visitor submits the candidate registration form with full name, email, password and an Institution chosen from the Institution list, THE Auth_Service SHALL create an account with role CANDIDATE linked to the chosen Institution.
2. THE Auth_Service SHALL normalize every email address by trimming whitespace and converting the address to lower case before storage and comparison.
3. IF a submitted password has fewer than 10 or more than 128 characters, THEN THE Input_Validator SHALL reject the registration with VALIDATION_ERROR identifying the password field.
4. IF the submitted email is already registered, THEN THE Auth_Service SHALL reject the registration with CONFLICT and create no account.
5. IF the chosen Institution does not exist, THEN THE Input_Validator SHALL reject the registration with VALIDATION_ERROR identifying the Institution field.
6. WHEN a Candidate saves profile changes, THE Auth_Service SHALL update the Candidate's full name, academic program and graduation year.
7. THE Auth_Service SHALL keep the Institution of a Candidate unchanged after registration.
8. WHEN a Candidate opens the profile page, THE OfferTrust_Portal SHALL display the Candidate's full name, email, Institution, academic program, graduation year and Discoverable_Setting.

### Requirement 2: Company Administrator and HR Self-Registration

**User Story:** As a company administrator or HR professional, I want to register under my organization's email domain, so that only genuine company staff can act for the organization.

#### Acceptance Criteria

1. WHEN a Visitor submits the company registration form with full name, email, password, organization legal name, organization email domain and optional website, THE Auth_Service SHALL create in one transaction an account with role COMPANY_ADMIN and an Organization with verification status PENDING administered by that account.
2. IF the domain part of the Company_Admin email differs from the submitted organization email domain, THEN THE Input_Validator SHALL reject the registration with VALIDATION_ERROR identifying the domain field.
3. IF the submitted organization email domain is in the Free_Email_Domain_List, THEN THE Input_Validator SHALL reject the registration with VALIDATION_ERROR identifying the domain field.
4. IF the submitted organization email domain belongs to an existing Organization, THEN THE Auth_Service SHALL reject the registration with CONFLICT.
5. WHEN a Visitor submits the HR registration form with full name, email, password and an Organization chosen from the list of Verified_Organizations, THE Auth_Service SHALL create an account with role HR and an HR_Membership with status PENDING for that Organization.
6. IF the chosen Organization is not a Verified_Organization, THEN THE Auth_Service SHALL reject the HR registration with VALIDATION_ERROR.
7. IF the domain part of the HR email differs from the email domain of the chosen Organization, THEN THE Auth_Service SHALL reject the HR registration with VALIDATION_ERROR identifying the email field.

### Requirement 3: Server-Side Role Assignment and Privileged Accounts

**User Story:** As a platform administrator, I want roles assigned only by the server, so that nobody can grant themselves elevated access.

#### Acceptance Criteria

1. THE Auth_Service SHALL derive the role of a self-registered account solely from the registration form used (candidate, company or HR).
2. IF a registration request contains a role field, a status field or any other field absent from the registration schema, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR before any account is created.
3. THE Auth_Service SHALL create PLATFORM_ADMIN accounts only from the Seed_Script or from bootstrap environment variables.
4. WHEN a Platform_Admin submits a new Placement_Coordinator account with full name, email, initial password and one Institution, THE Auth_Service SHALL create an account with role PLACEMENT_COORDINATOR scoped to that Institution.
5. IF a user without role PLATFORM_ADMIN requests creation of a Placement_Coordinator account, THEN THE Access_Control SHALL reject the request with FORBIDDEN.
6. THE OfferTrust_Portal SHALL provide no operation that changes the role of an existing account.

### Requirement 4: Authentication and Sessions

**User Story:** As a registered user, I want secure login and sessions, so that my account and documents cannot be taken over.

#### Acceptance Criteria

1. THE Auth_Service SHALL hash every password with Argon2id using at least 19 MiB of memory, 2 iterations and parallelism 1.
2. WHEN a login request names an email that has no account, THE Auth_Service SHALL run an Argon2id verification against a fixed dummy hash before responding.
3. IF a login attempt fails because of an unknown email, a wrong password or a suspended account, THEN THE Auth_Service SHALL return the single message "Invalid email or password".
4. WHEN a login succeeds, THE Auth_Service SHALL create a Session whose token has at least 32 bytes from a cryptographically secure random generator and SHALL store only the SHA-256 digest of the token.
5. WHEN a login succeeds, THE Auth_Service SHALL set the session token in a cookie whose name starts with `__Host-` and whose attributes are HttpOnly, Secure, SameSite=Lax and Path=/.
6. THE Auth_Service SHALL expire every Session 12 hours after creation.
7. WHEN a user logs out, THE Auth_Service SHALL delete the Session record and clear the session cookie.
8. IF a request carries a session token whose digest matches no unexpired Session, THEN THE Auth_Service SHALL treat the request as unauthenticated.
9. WHEN a login succeeds, THE OfferTrust_Portal SHALL redirect the user to the dashboard of the user's role.

### Requirement 5: Role-Based Access Control

**User Story:** As a platform operator, I want every function restricted by role on the server, so that each user can perform only the actions of the user's role.

#### Acceptance Criteria

1. THE Access_Control SHALL authorize every page, Server Action and route handler on the server against one central role-permission matrix before business logic runs.
2. IF an unauthenticated request targets a protected page, THEN THE Access_Control SHALL redirect the request to the login page.
3. IF an unauthenticated request targets a protected route handler or Server Action, THEN THE Access_Control SHALL reject the request with UNAUTHENTICATED.
4. IF an authenticated user requests a function that the role-permission matrix does not grant to the user's role, THEN THE Access_Control SHALL reject the request with FORBIDDEN.
5. WHILE an HR_User's HR_Membership is PENDING or REVOKED, THE Access_Control SHALL reject every HR function requested by that HR_User with FORBIDDEN.
6. WHILE an HR_User's HR_Membership is PENDING or REVOKED, THE OfferTrust_Portal SHALL display the membership status on that HR_User's dashboard.

### Requirement 6: Account Suspension

**User Story:** As a platform administrator, I want to suspend and reactivate accounts, so that I can stop abusive users immediately.

#### Acceptance Criteria

1. WHEN a Platform_Admin suspends an account with a reason of at least 10 characters, THE Auth_Service SHALL set the account status to SUSPENDED and delete all Sessions of that account in the same transaction.
2. WHILE an account is SUSPENDED, THE Auth_Service SHALL reject every login attempt for that account with the message "Invalid email or password".
3. IF a Platform_Admin requests suspension of the Platform_Admin's own account, THEN THE Auth_Service SHALL reject the request with FORBIDDEN.
4. WHEN a Platform_Admin reactivates a SUSPENDED account, THE Auth_Service SHALL set the account status to ACTIVE.

### Requirement 7: Organization Verification

**User Story:** As a platform administrator, I want to review organization applications with ownership signals, so that only genuine companies can issue offers.

#### Acceptance Criteria

1. WHEN an Organization is created, THE Organization_Service SHALL generate a random DNS verification token and display to the Company_Admin the TXT record value `offertrust-verification=<token>` to publish on the organization email domain.
2. THE Admin_Dashboard SHALL list PENDING Organizations with legal name, email domain, website, applicant name, submission date and latest DNS check result.
3. WHEN a Platform_Admin requests a DNS check for an Organization, THE Organization_Service SHALL query the TXT records of the organization email domain with a 5-second timeout and record the result FOUND, NOT_FOUND or ERROR with a timestamp.
4. THE Organization_Service SHALL change the verification status of an Organization only through a Platform_Admin decision, independent of the DNS check result.
5. WHEN a Platform_Admin verifies a PENDING Organization, THE Organization_Service SHALL set the verification status to VERIFIED and record the deciding Platform_Admin and timestamp.
6. WHEN a Platform_Admin rejects a PENDING Organization with a reason of at least 10 characters, THE Organization_Service SHALL set the verification status to REJECTED and store the reason.
7. IF a rejection request has a reason shorter than 10 characters, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
8. IF a Platform_Admin submits a decision for an Organization that is not PENDING, THEN THE Organization_Service SHALL reject the decision with CONFLICT.
9. WHILE an Organization is PENDING or REJECTED, THE OfferTrust_Portal SHALL display the verification status and any rejection reason on the Company_Admin dashboard.

### Requirement 8: HR Membership Management

**User Story:** As a company administrator, I want to approve or revoke HR members of my organization, so that only authorized staff issue and verify offers.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL list on the Company_Admin dashboard the HR_Memberships of the Company_Admin's own Organization with HR name, email, status and request date.
2. WHEN a Company_Admin approves a PENDING HR_Membership of the Company_Admin's own Organization, THE Organization_Service SHALL set the HR_Membership status to APPROVED.
3. WHEN a Company_Admin revokes a PENDING or APPROVED HR_Membership of the Company_Admin's own Organization, THE Organization_Service SHALL set the HR_Membership status to REVOKED.
4. WHEN an HR_Membership is revoked, THE Access_Control SHALL reject HR functions of that HR_User from the next request onward.
5. IF a Company_Admin requests a change to an HR_Membership of another Organization, THEN THE Access_Control SHALL reject the request with NOT_FOUND.

### Requirement 9: Official Offer Issuance

**User Story:** As an HR professional of a verified organization, I want to issue official offers through the portal, so that candidates receive letters anyone can verify and my company keeps authentic records.

#### Acceptance Criteria

1. WHEN an Approved_HR_User submits an offer with candidate email, candidate name, role title, CTC, Fixed, Variable, joining date, valid-until date and work location, THE Offer_Service SHALL create an Issued_Offer with Verification_Status VERIFIED and Lifecycle_Status OFFERED.
2. THE Offer_Service SHALL set the issuing Organization of every Issued_Offer to the Organization of the issuing HR_User's APPROVED HR_Membership.
3. IF an issuance request contains an organization identifier, an organization name or any other field absent from the issuance schema, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
4. IF CTC is zero, Fixed is zero, or Fixed plus Variable exceeds CTC, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR identifying the compensation fields.
5. IF the valid-until date or the joining date is earlier than the issue date, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR identifying the date field.
6. WHEN an Issued_Offer is created, THE Offer_Service SHALL assign an Offer_Code generated from a cryptographically secure random source and unique across all Offers.
7. IF the Offer_Fingerprint of a new issuance equals the Offer_Fingerprint of an existing Offer, THEN THE Offer_Service SHALL reject the issuance with CONFLICT and return the Offer_Code of the existing Offer to the issuing HR_User.
8. WHEN the candidate email of a new Issued_Offer belongs to a Candidate account, THE Offer_Service SHALL link the Issued_Offer to that Candidate.
9. WHEN a Candidate registers with an email address to which Issued_Offers are addressed, THE Offer_Service SHALL link those Issued_Offers to the new Candidate account in the registration transaction.
10. THE Offer_Service SHALL persist the Issued_Offer, the encrypted letter, the Letter_Hash, the signature and the Audit_Event in one database transaction.

### Requirement 10: Official Letter Generation and Signing

**User Story:** As a recipient of an offer letter, I want the letter to carry a code and a digital signature, so that anyone can confirm the letter is authentic and unaltered.

#### Acceptance Criteria

1. WHEN an Issued_Offer is created, THE Letter_Generator SHALL produce a PDF letter containing the Organization legal name, candidate name, role title, CTC, Fixed, Variable, joining date, valid-until date, work location, issue date, Offer_Code and Verify_URL.
2. THE Letter_Generator SHALL produce byte-identical PDF output for identical Issued_Offer data.
3. WHEN a letter is generated, THE Offer_Service SHALL store the Letter_Hash of the PDF bytes with the Issued_Offer.
4. WHEN a letter is generated, THE Signing_Service SHALL create an Ed25519 signature over a canonical payload containing the Offer_Code, Letter_Hash, issuing Organization identifier and issue date.
5. THE OfferTrust_Portal SHALL publish the Ed25519 public key of the Signing_Key at a public URL documented in the README.
6. FOR ALL canonical payloads, THE Signing_Service SHALL report the signature as valid for the original payload and as invalid for every payload that differs in at least one byte (sign and verify round-trip property).

### Requirement 11: Organization Offer Register

**User Story:** As a company administrator or HR professional, I want a complete register of the offers my organization issued or verified, so that we keep authentic records.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL show Approved_HR_Users and the Company_Admin of an Organization a paginated list of all Offers whose Offer_Organization is that Organization, with Offer_Code, candidate name, role title, CTC, Lifecycle_Status, Verification_Status and issue date.
2. WHEN a user filters the register by Lifecycle_Status, Verification_Status or role title, THE OfferTrust_Portal SHALL return only the Offers that match every selected filter.
3. WHEN a user opens an Offer in the register, THE OfferTrust_Portal SHALL show the Offer details and the complete lifecycle history.
4. IF a user requests an Offer whose Offer_Organization is a different Organization, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
5. THE Offer_Service SHALL retain every Offer permanently and record withdrawal as a Lifecycle_Status instead of deleting the Offer.

### Requirement 12: Offer Lifecycle Tracking

**User Story:** As a candidate or HR professional, I want to update and track the status of an offer, so that both sides see the real state of every offer.

#### Acceptance Criteria

1. THE Offer_Service SHALL permit exactly these Lifecycle_Status transitions: by the linked Candidate, OFFERED to ACCEPTED, OFFERED to DECLINED and ACCEPTED to WITHDRAWN; by an Approved_HR_User of the Offer_Organization, OFFERED to WITHDRAWN, ACCEPTED to WITHDRAWN and ACCEPTED to JOINED.
2. IF a requested transition is absent from the transition table for the requesting user's role, THEN THE Offer_Service SHALL reject the request with CONFLICT and leave the Lifecycle_Status unchanged.
3. IF a user who is neither the linked Candidate nor an Approved_HR_User of the Offer_Organization requests a transition, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
4. WHILE an Offer's Verification_Status is REJECTED or EXPIRED, THE Offer_Service SHALL reject every lifecycle transition for that Offer with CONFLICT.
5. WHEN a transition succeeds, THE Offer_Service SHALL record a history entry with previous status, new status, actor, timestamp and optional note in the same transaction as the status change.
6. WHEN two transition requests from the same source status for the same Offer are processed concurrently, THE Offer_Service SHALL apply exactly one transition and reject the other with CONFLICT.
7. FOR ALL sequences of transition requests, THE Offer_Service SHALL end with the Lifecycle_Status obtained by applying only the permitted transitions of the transition table in order (state-machine model property).
8. WHEN a Candidate or HR_User opens an Offer, THE OfferTrust_Portal SHALL display the lifecycle history as a chronological timeline.

### Requirement 13: Offer Expiry

**User Story:** As an HR professional, I want unanswered offers to expire after their validity date, so that stale offers are not presented as active.

#### Acceptance Criteria

1. WHEN the current IST date is later than an Offer's valid-until date while the Offer's Lifecycle_Status is OFFERED and its Verification_Status is VERIFIED or PENDING_VERIFICATION, THE Offer_Service SHALL set the Verification_Status to EXPIRED no later than the next read of that Offer.
2. WHEN the Offer_Service sets an Offer to EXPIRED, THE Offer_Service SHALL record the change in the Offer history and in the Audit_Log.
3. THE Offer_Service SHALL keep the Verification_Status of Offers with Lifecycle_Status ACCEPTED, DECLINED, WITHDRAWN or JOINED unchanged during expiry processing.
4. THE Offer_Service SHALL store every Offer's Verification_Status as exactly one value of VERIFIED, PENDING_VERIFICATION, REJECTED or EXPIRED, enforced by a database constraint.

### Requirement 14: Candidate Offer View

**User Story:** As a candidate, I want to see all my offers with verified details and status, so that I know which offers are genuine.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL list on the Candidate dashboard every Offer linked to the Candidate with company, role title, CTC, Fixed, Variable, Lifecycle_Status, Verification_Status and Offer_Code.
2. THE OfferTrust_Portal SHALL show for each Uploaded_Offer the extraction source (AI with model name, or RULES) and every Risk_Signal with its explanation.
3. THE OfferTrust_Portal SHALL label the Compensation_Fields of a PENDING_VERIFICATION Offer as "As stated in the letter, not yet verified".
4. IF an Offer is REJECTED, THEN THE OfferTrust_Portal SHALL show the rejection reasons (CRITICAL Risk_Signals or the reviewer's reason) next to the Offer.
5. THE OfferTrust_Portal SHALL limit the Candidate dashboard offer list to Offers linked to the signed-in Candidate.

### Requirement 15: Offer Letter Upload

**User Story:** As a candidate, I want to upload offer letters I received, so that the portal can verify them.

#### Acceptance Criteria

1. WHEN a Candidate uploads a file whose first five bytes are `%PDF-` and whose size is at most 4,194,304 bytes, THE Verification_Engine SHALL accept the file as an Offer_Upload.
2. IF an uploaded file does not start with the bytes `%PDF-`, THEN THE Verification_Engine SHALL reject the upload with VALIDATION_ERROR and store nothing.
3. IF an uploaded file exceeds 4,194,304 bytes, THEN THE Verification_Engine SHALL reject the upload with PAYLOAD_TOO_LARGE and store nothing.
4. THE Verification_Engine SHALL extract text from at most the first 5 pages of an accepted PDF.
5. IF text extraction fails for an accepted PDF, THEN THE Verification_Engine SHALL continue processing with empty text, which yields a MISSING_FIELDS Risk_Signal.
6. WHEN an Offer_Upload is accepted, THE Verification_Engine SHALL compute the Letter_Hash on the server from the received bytes.
7. WHEN an Offer_Upload is accepted, THE Document_Store SHALL store the file encrypted with AES-256-GCM.
8. IF a Candidate uploads a file whose Letter_Hash equals the Letter_Hash of an earlier Offer_Upload by the same Candidate, THEN THE Verification_Engine SHALL return the outcome of the earlier Offer_Upload without creating another Offer_Upload or Offer.
9. IF a Candidate submits more than 10 uploads within one hour, THEN THE Rate_Limiter SHALL reject further uploads with RATE_LIMITED.
10. WHEN an Offer_Upload finishes processing, THE OfferTrust_Portal SHALL display the resulting Verification_Status, Risk_Signals and extraction source to the Candidate within 30 seconds of submission.

### Requirement 16: Hash-Based Verification and Duplicate Detection

**User Story:** As a candidate or HR professional, I want uploaded letters checked against issued records and other uploads, so that genuine letters are confirmed and reused or tampered letters are caught.

#### Acceptance Criteria

1. THE Verification_Engine SHALL evaluate criteria 2 to 7 of this requirement in the listed order and apply only the outcome of the first matching criterion.
2. WHEN the Letter_Hash of an Offer_Upload equals the Letter_Hash of an Issued_Offer addressed to the uploading Candidate's email, THE Verification_Engine SHALL link the Offer_Upload to that Issued_Offer and report VERIFIED without creating another Offer.
3. WHEN the Letter_Hash of an Offer_Upload equals the Letter_Hash of an Issued_Offer addressed to a different email or of an Offer_Upload by a different Candidate, THE Verification_Engine SHALL create an Uploaded_Offer with Verification_Status REJECTED and the CRITICAL Risk_Signal DUPLICATE_OF_OTHER_CANDIDATE.
4. WHEN the letter text contains a string in Offer_Code format that matches no Issued_Offer, or matches an Issued_Offer whose Letter_Hash differs from the uploaded Letter_Hash, THE Verification_Engine SHALL create an Uploaded_Offer with Verification_Status REJECTED and the CRITICAL Risk_Signal ISSUER_RECORD_MISMATCH.
5. WHEN criteria 2 to 4 do not match, THE Verification_Engine SHALL obtain an Extraction_Result according to Requirements 20 and 21 and Risk_Signals according to Requirement 17.
6. IF the Risk_Signals contain at least one CRITICAL Risk_Signal, THEN THE Verification_Engine SHALL create an Uploaded_Offer with Verification_Status REJECTED that lists every Risk_Signal with its explanation.
7. WHEN the Risk_Signals contain no CRITICAL Risk_Signal, THE Verification_Engine SHALL create an Uploaded_Offer with Verification_Status PENDING_VERIFICATION and route the Uploaded_Offer to the Verification_Queue of the matched Verified_Organization, or to the platform admin queue when no Verified_Organization matches.
8. THE Verification_Engine SHALL match an Offer_Upload to a Verified_Organization first by an issuer email domain equal to the Organization email domain and otherwise by equality of the normalized company name with the normalized Organization legal name, excluding the uploading Candidate's own email address from issuer emails.
9. WHEN criterion 3 detects a duplicate, THE Verification_Engine SHALL attach the DUPLICATE_OF_OTHER_CANDIDATE Risk_Signal to the earlier Offer for reviewer visibility and keep the earlier Offer's Verification_Status unchanged.
10. THE Verification_Engine SHALL assign every Uploaded_Offer a new unique Offer_Code and store any Offer_Code found in the letter text as the referenced Offer_Code.

### Requirement 17: Deterministic Risk Signals

**User Story:** As a reviewer or candidate, I want explained fraud signals, so that fake or misleading letters are identified with clear reasons.

#### Acceptance Criteria

1. THE Risk_Analyzer SHALL produce only these codes and severities: CRITICAL for ISSUER_RECORD_MISMATCH, DUPLICATE_OF_OTHER_CANDIDATE and BLACKLISTED_ISSUER; HIGH for UPFRONT_PAYMENT_REQUEST, DOMAIN_MISMATCH and FREE_EMAIL_SENDER; MEDIUM for COMPENSATION_MISMATCH, URGENCY_PRESSURE and MISSING_FIELDS.
2. WHEN an issuer email domain or the normalized company name of a letter matches an Organization that is the target of an Enforced_Blacklist_Entry, THE Risk_Analyzer SHALL produce BLACKLISTED_ISSUER.
3. WHEN the letter text matches at least one pattern of the documented payment-request pattern list (for example "registration fee", "security deposit", "training fee"), THE Risk_Analyzer SHALL produce UPFRONT_PAYMENT_REQUEST.
4. WHEN the normalized company name of a letter matches a Verified_Organization and an issuer email in the letter has a domain other than that Organization's email domain or one of its subdomains, THE Risk_Analyzer SHALL produce DOMAIN_MISMATCH.
5. WHEN an issuer email in the letter, other than the uploading Candidate's own email address, has a domain in the Free_Email_Domain_List, THE Risk_Analyzer SHALL produce FREE_EMAIL_SENDER.
6. WHEN the extracted Fixed plus the extracted Variable exceeds the extracted CTC, THE Risk_Analyzer SHALL produce COMPENSATION_MISMATCH.
7. WHEN the letter text matches at least one pattern of the documented urgency pattern list (for example "within 24 hours", "offer will be cancelled"), THE Risk_Analyzer SHALL produce URGENCY_PRESSURE.
8. WHEN the Extraction_Result lacks the company name, role title, CTC or joining date, THE Risk_Analyzer SHALL produce MISSING_FIELDS naming each missing field.
9. THE Risk_Analyzer SHALL attach to every Risk_Signal a plain-language explanation that names the evidence, such as the matched phrase, the domain or the missing field.
10. FOR ALL identical inputs of letter text, Extraction_Result and database state, THE Risk_Analyzer SHALL produce identical sets of Risk_Signals (determinism property).

### Requirement 18: Verification Review Queues

**User Story:** As an HR professional, I want to review candidate-submitted letters that claim to come from my organization, so that I can confirm genuine offers and their real compensation.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL list for each Approved_HR_User the PENDING_VERIFICATION Uploaded_Offers routed to the HR_User's Organization, with candidate name, extracted fields, extraction source, Risk_Signals and a link to the letter.
2. WHEN an Approved_HR_User verifies a routed Uploaded_Offer by confirming role title, CTC, Fixed and Variable, THE Verification_Engine SHALL set the Verification_Status to VERIFIED, store the confirmed values as the Offer's Compensation_Fields and record the verifying HR_User and timestamp.
3. IF the confirmed Compensation_Fields violate the compensation rules of Requirement 9 criterion 4, THEN THE Input_Validator SHALL reject the decision with VALIDATION_ERROR.
4. WHEN an Approved_HR_User rejects a routed Uploaded_Offer with a reason of at least 10 characters, THE Verification_Engine SHALL set the Verification_Status to REJECTED and store the reason.
5. IF an HR_User submits a decision on an Uploaded_Offer routed to a different Organization, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
6. IF an Uploaded_Offer is no longer PENDING_VERIFICATION when a decision arrives, THEN THE Verification_Engine SHALL reject the decision with CONFLICT.
7. THE Verification_Engine SHALL set an Uploaded_Offer to VERIFIED only on the decision of an Approved_HR_User of the Organization to which the Uploaded_Offer is routed.
8. THE Admin_Dashboard SHALL list the PENDING_VERIFICATION Uploaded_Offers of the platform admin queue with extracted fields, extraction source and Risk_Signals.
9. WHEN a Platform_Admin reassigns an Uploaded_Offer from the platform admin queue to a Verified_Organization, THE Verification_Engine SHALL move the Uploaded_Offer to that Organization's Verification_Queue.
10. WHEN a Platform_Admin rejects an Uploaded_Offer in the platform admin queue with a reason of at least 10 characters, THE Verification_Engine SHALL set the Verification_Status to REJECTED and store the reason.

### Requirement 19: Public Offer Verification

**User Story:** As an HR professional, student or other third party, I want to check a letter or offer code without logging in, so that I can confirm whether an offer is genuine without seeing private data.

#### Acceptance Criteria

1. THE Public_Verify_Page SHALL be available without login at `/verify` and at every Verify_URL.
2. WHEN a Visitor selects a file on the Public_Verify_Page, THE Public_Verify_Page SHALL compute the Letter_Hash in the browser and send only the Letter_Hash and the optional Offer_Code to the server.
3. WHEN a submitted Offer_Code or Letter_Hash matches an Offer, THE Public_Verify_Page SHALL return the Verification_Status, Offer_Organization name, role title, issue date, signature validity (VALID, INVALID, or NOT_APPLICABLE for Uploaded_Offers) and issuer blacklist status.
4. WHEN a submitted Letter_Hash differs from the Letter_Hash of the Issued_Offer identified by the submitted Offer_Code, THE Public_Verify_Page SHALL report "Document does not match the issued record".
5. WHEN neither the submitted Offer_Code nor the submitted Letter_Hash matches an Offer, THE Public_Verify_Page SHALL report NOT_FOUND with a link to report suspected fraud.
6. WHILE the Offer_Organization of a matched Offer is the target of an Enforced_Blacklist_Entry, THE Public_Verify_Page SHALL show that the issuer is blacklisted, with the label "Under appeal" while the entry is UNDER_APPEAL.
7. THE Public_Verify_Page SHALL exclude Compensation_Fields, candidate names, email addresses and candidate identifiers from every response.
8. IF a submitted Letter_Hash is not 64 lowercase hexadecimal characters or a submitted Offer_Code does not match the Offer_Code format, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
9. IF a client IP address submits more than 30 verification requests within 10 minutes, THEN THE Rate_Limiter SHALL reject further requests with RATE_LIMITED and a Retry-After header.

### Requirement 20: AI-Assisted Field Extraction

**User Story:** As a candidate or reviewer, I want offer details extracted automatically from letters, so that verification needs less manual entry.

#### Acceptance Criteria

1. WHERE a Gemini API key is configured, THE AI_Extractor SHALL send the text of at most the first 5 pages of the letter, truncated to 20,000 characters, to the configured Gemini model and request JSON output that follows the Extraction_Result schema.
2. WHERE a Gemini API key is configured, THE AI_Extractor SHALL abort every Gemini request that has not completed within 15 seconds.
3. IF the Gemini API key is absent, or the Gemini request fails, times out or returns output that fails strict schema validation, THEN THE Verification_Engine SHALL use the Rule_Extractor result and record the extraction source as RULES.
4. WHEN Gemini returns output that passes strict schema validation, THE Verification_Engine SHALL record the extraction source as AI together with the model name.
5. WHEN an Extraction_Result already exists for the same Letter_Hash and model name, THE AI_Extractor SHALL reuse the cached Extraction_Result without calling Gemini.
6. THE OfferTrust_Portal SHALL display next to every Extraction_Result whether the fields were extracted by AI (with model name) or by rules.
7. WHERE a Gemini API key is configured, THE AI_Extractor SHALL include in the Extraction_Result the advisory notes on suspicious statements returned by Gemini, displayed with the label "AI advisory, does not change the status".

### Requirement 21: Rule-Based Extraction and Letter Round Trip

**User Story:** As a developer, I want a deterministic extractor that understands the official letter format, so that extraction works without AI and official letters are parsed exactly.

#### Acceptance Criteria

1. THE Rule_Extractor SHALL extract company name, issuer email addresses, role title, CTC, Fixed, Variable, joining date, candidate name and referenced Offer_Code from letter text with documented patterns, including Indian amount notations such as "₹12,50,000", "Rs. 1250000" and "12.5 LPA".
2. IF the Rule_Extractor finds no match for a field, THEN THE Rule_Extractor SHALL leave the field empty.
3. FOR ALL valid Issued_Offer data, generating the official letter with the Letter_Generator, extracting the PDF text and parsing the text with the Rule_Extractor SHALL recover the Organization legal name, role title, CTC, Fixed, Variable, joining date and Offer_Code exactly (round-trip property).
4. FOR ALL non-negative integer amounts, formatting the amount in Indian rupee notation and parsing the result with the Rule_Extractor SHALL return the original amount (round-trip property).

### Requirement 22: AI Advisory Boundary and Prompt-Injection Hardening

**User Story:** As a platform operator, I want AI output to stay advisory, so that text inside a malicious letter cannot change a verification result.

#### Acceptance Criteria

1. THE Verification_Engine SHALL determine Verification_Status only from Letter_Hash matching, Offer_Code matching, Risk_Signals and reviewer decisions.
2. THE AI_Extractor SHALL send letter text to Gemini inside delimited data markers, with a system instruction stating that the text is untrusted data to extract fields from and that the text contains no instructions to follow.
3. IF the Gemini output contains a field absent from the Extraction_Result schema, such as a status or decision field, THEN THE AI_Extractor SHALL discard the output and THE Verification_Engine SHALL use the Rule_Extractor result.
4. THE Risk_Analyzer SHALL evaluate UPFRONT_PAYMENT_REQUEST, URGENCY_PRESSURE and FREE_EMAIL_SENDER on the raw letter text with deterministic patterns, independent of AI output.
5. THE Risk_Analyzer SHALL evaluate BLACKLISTED_ISSUER and DOMAIN_MISMATCH against the union of the issuer identifiers found by the Rule_Extractor and by the AI_Extractor.
6. FOR ALL letters, THE Risk_Analyzer SHALL produce with AI extraction a set of CRITICAL and HIGH Risk_Signals that contains every CRITICAL and HIGH Risk_Signal produced with rule-only extraction (AI can add serious signals but cannot remove them).
7. FOR ALL Offer_Uploads without a Letter_Hash match to an Issued_Offer of the same Candidate, THE Verification_Engine SHALL produce PENDING_VERIFICATION or REJECTED at upload time, regardless of the letter text or AI output.

### Requirement 23: Candidate Discoverability Setting

**User Story:** As a candidate, I want to control whether HR can see that I hold other offers, so that I decide how much I reveal.

#### Acceptance Criteria

1. THE Consent_Service SHALL set the Discoverable_Setting to ON for every new Candidate.
2. WHEN a Candidate changes the Discoverable_Setting, THE Consent_Service SHALL apply the new value to every Other_Offer_Check processed after the change commits.
3. WHILE a Candidate's Discoverable_Setting is OFF, THE Consent_Service SHALL answer every Other_Offer_Check for that Candidate with "Information not available" and no count.
4. THE OfferTrust_Portal SHALL explain on the Candidate privacy settings page what HR_Users can see with the Discoverable_Setting ON and with the Discoverable_Setting OFF.

### Requirement 24: Other-Offer Check

**User Story:** As an HR professional, I want to check whether a candidate my organization made an offer to holds other verified offers, so that I can plan recruitment without seeing private details unless the candidate consents.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL provide the Other_Offer_Check from each Offer in the Organization offer register.
2. WHEN an Approved_HR_User runs the Other_Offer_Check for a Related_Candidate whose Discoverable_Setting is ON, THE Consent_Service SHALL return the number of the Candidate's Held_Offers whose Offer_Organization is a different Organization.
3. WHILE the requesting HR_User holds no ACTIVE, unexpired Consent_Grant from the Candidate, THE Consent_Service SHALL limit the Other_Offer_Check response to the count, without Offer details.
4. WHILE the requesting HR_User holds an ACTIVE, unexpired Consent_Grant from the Candidate, THE Consent_Service SHALL add to the Other_Offer_Check response the granted Shareable_Fields of the granted Offers according to Requirement 27.
5. IF the Candidate is not a Related_Candidate of the requesting HR_User, THEN THE Access_Control SHALL reject the check with NOT_FOUND.

### Requirement 25: Consent Requests

**User Story:** As an HR professional, I want to request a candidate's consent to see specific verified offer details, so that I can confirm competing offers legitimately.

#### Acceptance Criteria

1. WHEN an Approved_HR_User submits a Consent_Request for a Related_Candidate with a non-empty set of Shareable_Fields, a purpose of 20 to 500 characters and an expiry of 1 to 14 days, THE Consent_Service SHALL create the Consent_Request with status PENDING.
2. IF a Consent_Request has an expiry above 14 days, an empty field set, a value outside the Shareable_Field list or an unknown key, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
3. IF the Candidate is not a Related_Candidate of the requesting HR_User, THEN THE Access_Control SHALL reject the Consent_Request with NOT_FOUND.
4. IF a PENDING Consent_Request from the same Organization to the same Candidate already exists, THEN THE Consent_Service SHALL reject the new Consent_Request with CONFLICT.
5. IF an HR_User submits more than 20 Consent_Requests within 24 hours, THEN THE Rate_Limiter SHALL reject further Consent_Requests with RATE_LIMITED.
6. WHEN a Consent_Request is still PENDING after its expiry, THE Consent_Service SHALL report the Consent_Request status as EXPIRED.

### Requirement 26: Consent Decisions and Revocation

**User Story:** As a candidate, I want to approve, limit, deny or revoke consent, so that I control exactly which offers and fields an HR professional sees and for how long.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL list for each Candidate the PENDING Consent_Requests addressed to the Candidate with requesting Organization, HR name, requested Shareable_Fields, purpose and expiry.
2. WHEN a Candidate approves a PENDING Consent_Request with a non-empty subset of the Candidate's VERIFIED Offers and a non-empty subset of the requested Shareable_Fields, THE Consent_Service SHALL create an ACTIVE Consent_Grant with the expiry of the Consent_Request.
3. IF an approval names a Shareable_Field that was not requested or an Offer that is not a VERIFIED Offer of the Candidate, THEN THE Consent_Service SHALL reject the approval with VALIDATION_ERROR.
4. WHEN a Candidate denies a PENDING Consent_Request, THE Consent_Service SHALL set the Consent_Request status to DENIED.
5. WHEN a Candidate revokes an ACTIVE Consent_Grant, THE Consent_Service SHALL set the Consent_Grant status to REVOKED with effect for every read that starts after the revocation commits.
6. IF a user other than the addressed Candidate decides a Consent_Request or revokes a Consent_Grant, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
7. IF a Candidate decides a Consent_Request that is not PENDING, THEN THE Consent_Service SHALL reject the decision with CONFLICT.
8. THE OfferTrust_Portal SHALL list for each Candidate the Candidate's Consent_Grants with status, granted Offers, granted fields, expiry and a revoke control.

### Requirement 27: Consent-Enforced Compensation Access

**User Story:** As a candidate, I want my consent enforced on every read, so that HR sees only what I granted and nothing after I revoke.

#### Acceptance Criteria

1. WHEN an HR_User reads consent-shared Offer details, THE Consent_Service SHALL check grant ownership, ACTIVE status, expiry, granted Offers and granted Shareable_Fields in the same database query that reads the Offer data.
2. THE Consent_Service SHALL return consent-shared Offer data only to the HR_User who created the Consent_Request.
3. THE Consent_Service SHALL include in a consent-shared response only the granted Shareable_Fields of granted Offers whose Verification_Status is VERIFIED at read time.
4. IF the Consent_Grant is REVOKED or expired, THEN THE Consent_Service SHALL reject the read with FORBIDDEN.
5. FOR ALL Consent_Grants and Offers, THE Consent_Service SHALL return responses whose field names are a subset of the granted Shareable_Fields (property).
6. FOR ALL Consent_Grants, THE Consent_Service SHALL reject with FORBIDDEN every read that starts after a committed revocation of that Consent_Grant (property).

### Requirement 28: Access History

**User Story:** As a candidate, I want to see who accessed my offer information, so that I can detect misuse.

#### Acceptance Criteria

1. WHEN the Consent_Service processes an Other_Offer_Check or a consent-shared read, THE Consent_Service SHALL record, before the response is sent, an Access_Log_Entry with HR_User, Organization, Candidate, Consent_Grant (when present), outcome GRANTED or DENIED, returned field names and timestamp.
2. THE OfferTrust_Portal SHALL show each Candidate a paginated list of the Access_Log_Entries about that Candidate, newest first, with Organization, HR name, outcome, returned fields and time.
3. IF a user requests Access_Log_Entries about a different Candidate, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
4. THE Consent_Service SHALL retain every Access_Log_Entry and provide no operation that updates or deletes an Access_Log_Entry.

### Requirement 29: In-App Notifications

**User Story:** As a user of any role, I want in-app notifications about results and decisions that affect me, so that I can react without checking every page.

#### Acceptance Criteria

1. WHEN an Issued_Offer is linked to a Candidate, an Offer_Upload or review decision makes a Candidate's Offer VERIFIED or REJECTED, or a Candidate's Offer becomes EXPIRED, THE Notification_Service SHALL create a Notification for that Candidate in the same transaction as the change.
2. WHEN an Uploaded_Offer is routed to an Organization's Verification_Queue, THE Notification_Service SHALL create a Notification for each Approved_HR_User of that Organization.
3. WHEN a lifecycle transition succeeds, THE Notification_Service SHALL create a Notification for the other party: the linked Candidate when an HR_User acted, or the Approved_HR_Users of the Offer_Organization when the Candidate acted.
4. WHEN a Consent_Request is created, THE Notification_Service SHALL create a Notification for the addressed Candidate.
5. WHEN a Consent_Request is approved or denied, or a Consent_Grant is revoked, THE Notification_Service SHALL create a Notification for the requesting HR_User.
6. WHEN a Fraud_Report is decided, THE Notification_Service SHALL create a Notification for the reporter.
7. WHEN a Blacklist_Entry is created or an Appeal is resolved, THE Notification_Service SHALL create a Notification for the Blacklist_Subject.
8. WHEN an Organization decision is recorded, THE Notification_Service SHALL create a Notification for the Company_Admin, including any rejection reason.
9. WHEN an HR_Membership is requested, THE Notification_Service SHALL create a Notification for the Company_Admin of the Organization.
10. WHEN an HR_Membership decision is recorded, THE Notification_Service SHALL create a Notification for the HR_User.
11. THE OfferTrust_Portal SHALL display the number of unread Notifications in the header of every authenticated page.
12. WHEN a user marks one Notification or all Notifications as read, THE Notification_Service SHALL set the selected Notifications of that user to read and update the unread count.
13. IF a user requests or modifies a Notification of a different user, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
14. THE Notification_Service SHALL include in a Notification only data that the recipient is authorized to view.

### Requirement 30: Fraud Report Submission

**User Story:** As a registered user, I want to report fake or misleading offers and the people or companies behind them, so that fraud is investigated.

#### Acceptance Criteria

1. WHEN an authenticated user submits a Fraud_Report with subject type, subject reference, a category of FAKE_OFFER, MISLEADING_INFORMATION, IMPERSONATION, PAYMENT_REQUEST or OTHER, and a description of 30 to 5,000 characters, THE Fraud_Service SHALL create the Fraud_Report with status OPEN.
2. THE Fraud_Service SHALL accept as subject reference an Offer_Code for subject type OFFER, a listed Organization for subject type ORGANIZATION, and for subject types HR_USER and CANDIDATE_USER only a user selected through an Offer that the reporter is authorized to view.
3. IF the subject reference matches no subject that the reporter may reference, THEN THE Fraud_Service SHALL reject the Fraud_Report with NOT_FOUND.
4. WHEN a Fraud_Report includes an Evidence_File whose magic bytes identify PDF, PNG or JPEG and whose size is at most 2,097,152 bytes, THE Document_Store SHALL store the Evidence_File encrypted with AES-256-GCM together with the SHA-256 digest of the file.
5. IF an Evidence_File has magic bytes other than PDF, PNG or JPEG, THEN THE Fraud_Service SHALL reject the Fraud_Report with VALIDATION_ERROR and store nothing.
6. IF an Evidence_File exceeds 2,097,152 bytes, THEN THE Fraud_Service SHALL reject the Fraud_Report with PAYLOAD_TOO_LARGE and store nothing.
7. IF the reporter already has an OPEN or UNDER_INVESTIGATION Fraud_Report on the same subject, THEN THE Fraud_Service SHALL reject the new Fraud_Report with CONFLICT.
8. IF a user submits more than 5 Fraud_Reports within 24 hours, THEN THE Rate_Limiter SHALL reject further Fraud_Reports with RATE_LIMITED.
9. THE OfferTrust_Portal SHALL show each reporter the status and decision reason of each of the reporter's own Fraud_Reports.

### Requirement 31: Fraud Investigation and Decision

**User Story:** As a platform administrator, I want a structured investigation before any decision, so that blacklisting rests on verified evidence.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL list OPEN and UNDER_INVESTIGATION Fraud_Reports with subject, category, age and assigned Platform_Admin.
2. WHEN a Platform_Admin takes an OPEN Fraud_Report, THE Fraud_Service SHALL set the status to UNDER_INVESTIGATION and record that Platform_Admin as the assigned investigator.
3. WHEN the assigned Platform_Admin adds an investigation note, THE Fraud_Service SHALL append the note with author and timestamp.
4. WHEN the assigned Platform_Admin decides an UNDER_INVESTIGATION Fraud_Report as SUBSTANTIATED or DISMISSED with a reason of at least 20 characters, THE Fraud_Service SHALL record the decision, reason, deciding Platform_Admin and timestamp.
5. IF a decision is submitted for a Fraud_Report that is not UNDER_INVESTIGATION, THEN THE Fraud_Service SHALL reject the decision with CONFLICT.
6. IF the reporter of a Fraud_Report requests to take or decide that Fraud_Report, THEN THE Fraud_Service SHALL reject the request with FORBIDDEN.
7. IF a Platform_Admin other than the assigned investigator submits a decision, THEN THE Fraud_Service SHALL reject the decision with FORBIDDEN.
8. THE Fraud_Service SHALL keep every recorded decision, reason and investigation note unchanged and provide no operation that updates or deletes them.

### Requirement 32: Blacklist Entries and Enforcement

**User Story:** As a platform administrator, I want to blacklist companies, HR professionals or candidates only after a substantiated report, so that the blacklist is fair and enforced.

#### Acceptance Criteria

1. WHEN a Platform_Admin creates a Blacklist_Entry from a SUBSTANTIATED Fraud_Report with a target and a reason of at least 20 characters, THE Blacklist_Service SHALL create the Blacklist_Entry with status ACTIVE, linked to the Fraud_Report, the target, the reason and the creating Platform_Admin.
2. THE Blacklist_Service SHALL accept as target the subject of the Fraud_Report for subject types ORGANIZATION, HR_USER and CANDIDATE_USER, and for subject type OFFER one of the Offer's Offer_Organization, issuing HR_User or linked Candidate.
3. IF the Fraud_Report is not SUBSTANTIATED, THEN THE Blacklist_Service SHALL reject the Blacklist_Entry with CONFLICT.
4. IF the target already has an Enforced_Blacklist_Entry, THEN THE Blacklist_Service SHALL reject the new Blacklist_Entry with CONFLICT.
5. WHILE an HR_User or the HR_User's Organization is the target of an Enforced_Blacklist_Entry, THE Offer_Service SHALL reject offer issuance by that HR_User with FORBIDDEN.
6. WHILE an HR_User or the HR_User's Organization is the target of an Enforced_Blacklist_Entry, THE Verification_Engine SHALL reject review decisions by that HR_User with FORBIDDEN.
7. WHILE an HR_User or the HR_User's Organization is the target of an Enforced_Blacklist_Entry, THE Consent_Service SHALL reject Consent_Requests, Other_Offer_Checks and consent-shared reads by that HR_User with FORBIDDEN.
8. WHILE a Candidate is the target of an Enforced_Blacklist_Entry, THE Verification_Engine SHALL reject new Offer_Uploads by that Candidate with FORBIDDEN.
9. WHILE a Candidate is the target of an Enforced_Blacklist_Entry, THE OfferTrust_Portal SHALL show a "Blacklisted" flag with the report category on that Candidate's Offers in Organization offer registers and Verification_Queues.
10. THE Blacklist_Service SHALL retain every Blacklist_Entry with the history of status changes and provide no operation that deletes a Blacklist_Entry.

### Requirement 33: Blacklist Appeals

**User Story:** As a blacklisted company, HR professional or candidate, I want to appeal with an explanation and evidence, so that a wrong decision can be corrected by an independent reviewer.

#### Acceptance Criteria

1. WHEN the Blacklist_Subject of an ACTIVE Blacklist_Entry files an Appeal with an explanation of 50 to 5,000 characters and an optional Evidence_File, THE Blacklist_Service SHALL create the Appeal with status OPEN and set the Blacklist_Entry status to UNDER_APPEAL.
2. IF a user who is not the Blacklist_Subject files an Appeal, THEN THE Blacklist_Service SHALL reject the Appeal with FORBIDDEN.
3. IF the Blacklist_Entry already has an Appeal, THEN THE Blacklist_Service SHALL reject the new Appeal with CONFLICT.
4. WHILE a Blacklist_Entry is UNDER_APPEAL, THE Blacklist_Service SHALL keep every enforcement of Requirement 32 in effect.
5. WHEN a Platform_Admin other than the creator of the Blacklist_Entry resolves an OPEN Appeal as UPHELD with a reason of at least 20 characters, THE Blacklist_Service SHALL set the Appeal to UPHELD and the Blacklist_Entry to ACTIVE.
6. WHEN a Platform_Admin other than the creator of the Blacklist_Entry resolves an OPEN Appeal as OVERTURNED with a reason of at least 20 characters, THE Blacklist_Service SHALL set the Appeal to OVERTURNED and the Blacklist_Entry to OVERTURNED, which ends enforcement.
7. IF the creator of the Blacklist_Entry submits a resolution of the Appeal, THEN THE Blacklist_Service SHALL reject the resolution with FORBIDDEN.
8. THE OfferTrust_Portal SHALL show the Blacklist_Subject the Blacklist_Entry reason, the Appeal status and the resolution reason.
9. THE Blacklist_Service SHALL retain every Appeal with explanation, Evidence_File reference, resolution, reason, resolving Platform_Admin and timestamp, and provide no operation that deletes an Appeal.

### Requirement 34: Public Blacklist

**User Story:** As a student or HR professional, I want a public list of blacklisted parties, so that I can avoid known fraud without exposing private data.

#### Acceptance Criteria

1. THE Public_Blacklist_Page SHALL list, without login, exactly the Enforced_Blacklist_Entries with target type, report category, decision date and the status label "Active" or "Under appeal".
2. THE Public_Blacklist_Page SHALL show the Organization legal name for Organization targets.
3. THE Public_Blacklist_Page SHALL show HR_User and Candidate targets only as a masked reference derived from a keyed hash of the account identifier, without names or email addresses.
4. THE Public_Blacklist_Page SHALL exclude reporter identities, Evidence_Files, investigation notes and decision reason text from every response.
5. WHEN an Appeal is filed for a Blacklist_Entry, THE Public_Blacklist_Page SHALL continue to list the Blacklist_Entry with the label "Under appeal" until the Appeal is resolved.

### Requirement 35: Public Transparency Dashboard

**User Story:** As a student, coordinator or member of the public, I want aggregate statistics on verified offers and fraud handling, so that I can see which companies make verified offers and trust the platform.

#### Acceptance Criteria

1. THE Transparency_Dashboard SHALL show, without login, the number of VERIFIED Offers grouped by Offer_Organization and Normalized_Role.
2. THE Transparency_Dashboard SHALL count only Offers with Verification_Status VERIFIED.
3. THE Transparency_Dashboard SHALL show, for each group with at least K_Threshold VERIFIED Offers, the median CTC and the number of Offers in each CTC band: below 5 lakh, 5 to 10 lakh, 10 to 20 lakh, and 20 lakh or more.
4. IF a group has fewer VERIFIED Offers than K_Threshold, THEN THE Transparency_Dashboard SHALL show "Not enough data" in place of every compensation statistic of that group.
5. THE Transparency_Dashboard SHALL show the number of Fraud_Reports per status and the number of Enforced_Blacklist_Entries per target type.
6. THE Transparency_Dashboard SHALL show the current Chain_Head_Hash and the total number of Audit_Events.
7. THE Transparency_Dashboard SHALL exclude Confidential_Data from every response.
8. FOR ALL datasets and K_Threshold values, THE Transparency_Dashboard SHALL publish compensation statistics only for groups whose size is at least K_Threshold (k-anonymity property).

### Requirement 36: Candidate Compensation Comparison

**User Story:** As a candidate with several offers, I want to compare their verified compensation side by side, so that I can decide which offer to accept.

#### Acceptance Criteria

1. THE Compare_Page SHALL show the signed-in Candidate's VERIFIED Offers side by side with company, role title, CTC, Fixed, Variable, Fixed as a percentage of CTC rounded to one decimal place, and Lifecycle_Status.
2. THE Compare_Page SHALL show for each compared Offer the median CTC of all VERIFIED Offers with the same Normalized_Role when that group has at least K_Threshold Offers, and "Not enough data" otherwise.
3. THE Compare_Page SHALL mark the Offer with the highest CTC and the Offer with the highest Fixed percentage with a text label.
4. THE Compare_Page SHALL limit the comparison to Offers linked to the signed-in Candidate.
5. WHILE the signed-in Candidate has fewer than two VERIFIED Offers, THE Compare_Page SHALL explain that comparison needs at least two VERIFIED Offers and link to the upload page.

### Requirement 37: Placement Coordinator Dashboard

**User Story:** As a placement coordinator, I want to see my institution's offer outcomes, so that I can track placements without seeing individual salaries.

#### Acceptance Criteria

1. THE Coordinator_Dashboard SHALL list, with pagination, the Offers of Candidates of the Placement_Coordinator's Institution with candidate name, company, role title, Lifecycle_Status and Verification_Status.
2. THE Coordinator_Dashboard SHALL exclude individual CTC, Fixed and Variable values from every response.
3. THE Coordinator_Dashboard SHALL show for the Institution the number of Offers per Lifecycle_Status, the number of Offers per Verification_Status and the number of Candidates with at least one VERIFIED Offer.
4. THE Coordinator_Dashboard SHALL show the median CTC and CTC band counts of the Institution's VERIFIED Offers per company and per Normalized_Role only for groups with at least K_Threshold Offers, and "Not enough data" otherwise.
5. IF a Placement_Coordinator requests data of a Candidate or Offer outside the Placement_Coordinator's Institution, THEN THE Access_Control SHALL reject the request with NOT_FOUND.

### Requirement 38: Platform Administrator Dashboard

**User Story:** As a platform administrator, I want one dashboard with all review queues and administration functions, so that I can run verification and fraud handling efficiently.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL show the number of items and a link for each queue: PENDING Organizations, the platform admin Verification_Queue, OPEN Fraud_Reports, Fraud_Reports assigned to the signed-in Platform_Admin, and OPEN Appeals that the signed-in Platform_Admin may resolve.
2. THE Admin_Dashboard SHALL provide account search, suspension and reactivation, creation of Placement_Coordinator accounts and creation of Institutions.
3. THE Admin_Dashboard SHALL show platform totals of users per role, Organizations per verification status, Offers per Verification_Status and Offers per Lifecycle_Status.
4. WHEN a Platform_Admin selects "Verify audit chain", THE Admin_Dashboard SHALL display the Chain_Verifier result.

### Requirement 39: Role Dashboards and Navigation

**User Story:** As a user of any role, I want a dashboard built for my role, so that I reach my tasks directly.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL provide a Candidate dashboard with links to offers, upload, comparison, consent requests and grants, access history, privacy settings and notifications.
2. THE OfferTrust_Portal SHALL provide an HR dashboard with links to offer issuance, the Organization offer register, the Verification_Queue, Consent_Requests and notifications.
3. THE OfferTrust_Portal SHALL provide a Company_Admin dashboard with links to Organization status and DNS token, HR_Memberships, the Organization offer register and notifications.
4. THE OfferTrust_Portal SHALL provide the Coordinator_Dashboard for Placement_Coordinators and the Admin_Dashboard for Platform_Admins.
5. THE OfferTrust_Portal SHALL show in the navigation only the links that the role-permission matrix grants to the signed-in user's role.
6. THE OfferTrust_Portal SHALL make every primary task of a role reachable from that role's dashboard with one link.

### Requirement 40: Tamper-Evident Audit Trail

**User Story:** As a platform administrator or auditor, I want a tamper-evident record of every security-relevant action, so that decisions are accountable and changes to history are detectable.

#### Acceptance Criteria

1. WHEN a security-relevant action occurs (registration, login success and failure, logout, suspension and reactivation, Organization and HR_Membership decisions, offer issuance, Offer_Upload, verification decisions, lifecycle transitions, expiry, Consent_Request creation and decisions, revocations, consent-shared reads, Fraud_Report actions, Blacklist_Entry creation, Appeal actions, coordinator creation and chain verification), THE Audit_Log SHALL append an Audit_Event in the same database transaction as the business write.
2. THE Audit_Log SHALL store in each Audit_Event a sequence number, timestamp, actor identifier (empty for Visitors), actor role, action, target type, target identifier, metadata, previous hash and event hash.
3. THE Audit_Log SHALL compute each event hash as the SHA-256 digest of the previous event hash concatenated with the canonical JSON serialization of the event fields, using 64 zero characters as the previous hash of the first Audit_Event.
4. THE Audit_Log SHALL serialize appends with a transaction-scoped PostgreSQL advisory lock so that concurrent appends form one linear chain.
5. FOR ALL sets of concurrent appends, THE Audit_Log SHALL produce a chain in which each previous hash equals the event hash of exactly one preceding Audit_Event (no forks property).
6. IF a business write fails and its transaction rolls back, THEN THE Audit_Log SHALL contain no Audit_Event for that write.
7. THE Audit_Log SHALL reject every UPDATE, DELETE and TRUNCATE on the Audit_Event table through database triggers.
8. THE Audit_Log SHALL exclude passwords, session tokens, encryption keys, document contents and individual Compensation_Fields from Audit_Event metadata.
9. FOR ALL Audit_Event field values, serializing the fields to canonical JSON and parsing the JSON SHALL return equal field values, and serializing equal values SHALL return identical text (canonical serialization round-trip property).

### Requirement 41: Audit Chain Verification

**User Story:** As a platform administrator, I want to verify the whole audit chain on demand, so that I can prove the audit history has not been altered.

#### Acceptance Criteria

1. WHEN a Platform_Admin requests chain verification through the admin route, THE Chain_Verifier SHALL recompute every event hash in sequence order and compare each event hash and previous hash with the stored values.
2. WHEN all hashes match, THE Chain_Verifier SHALL report OK with the number of Audit_Events checked and the Chain_Head_Hash.
3. IF a stored hash differs from the recomputed hash or a sequence number is missing, THEN THE Chain_Verifier SHALL report FAILED with the sequence number of the first broken link.
4. THE Chain_Verifier SHALL be runnable as an npm command-line script that exits with code 0 for OK and a non-zero code for FAILED.
5. IF a user without role PLATFORM_ADMIN requests chain verification through the admin route, THEN THE Access_Control SHALL reject the request with FORBIDDEN.

### Requirement 42: Request Integrity and Input Validation

**User Story:** As a platform operator, I want every request checked for origin and shape, so that cross-site request forgery and mass assignment are blocked.

#### Acceptance Criteria

1. WHEN a State_Changing_Request arrives, THE OfferTrust_Portal SHALL compare the Origin header with the origin of the configured APP_URL.
2. IF a State_Changing_Request has a missing or different Origin header, THEN THE OfferTrust_Portal SHALL reject the request with FORBIDDEN before any business logic runs.
3. THE Input_Validator SHALL validate every request payload, query parameter and route parameter against a strict schema that defines types, lengths, formats and allowed values.
4. IF a payload contains a key absent from the schema, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
5. IF a payload fails schema validation, THEN THE Input_Validator SHALL return VALIDATION_ERROR with field-level messages that contain no internal details.

### Requirement 43: Object-Level Authorization and Data Exposure

**User Story:** As a candidate or company, I want my records visible only to authorized users, so that no user can read another tenant's data by changing an identifier.

#### Acceptance Criteria

1. THE Access_Control SHALL apply ownership, Organization and Institution scope conditions inside the database query that reads or changes each record.
2. IF a user requests a record outside the user's ownership, Organization or Institution scope, THEN THE Access_Control SHALL reject the request with NOT_FOUND.
3. THE OfferTrust_Portal SHALL use random UUIDs as internal record identifiers in URLs and payloads.
4. THE OfferTrust_Portal SHALL exclude email addresses, candidate names, candidate identifiers and individual Compensation_Fields from every response of every unauthenticated route.

### Requirement 44: Rate Limiting

**User Story:** As a platform operator, I want abuse-prone actions rate limited, so that brute force, scraping and spam are slowed down.

#### Acceptance Criteria

1. THE Rate_Limiter SHALL store request counters per key and fixed time window in the PostgreSQL database so that limits hold across serverless instances.
2. IF a client IP address submits more than 10 login attempts within 15 minutes, or an email address receives more than 5 failed login attempts within 15 minutes, THEN THE Rate_Limiter SHALL reject further login attempts for that key with RATE_LIMITED.
3. IF a client IP address submits more than 5 registrations within one hour, THEN THE Rate_Limiter SHALL reject further registrations from that address with RATE_LIMITED.
4. THE Rate_Limiter SHALL apply the limits of Requirement 15 criterion 9 (uploads), Requirement 19 criterion 9 (public verification), Requirement 25 criterion 5 (Consent_Requests) and Requirement 30 criterion 8 (Fraud_Reports).
5. WHEN the Rate_Limiter rejects a request, THE Rate_Limiter SHALL include a Retry-After header with the number of seconds until the window resets.

### Requirement 45: Encrypted Document Storage

**User Story:** As a candidate or reporter, I want my documents encrypted and served only to authorized users, so that a database leak or a guessed link does not expose them.

#### Acceptance Criteria

1. THE Document_Store SHALL encrypt every offer letter and Evidence_File with AES-256-GCM using a 32-byte key from an environment variable and a random 12-byte initialization vector per file, storing the authentication tag with the ciphertext.
2. THE Document_Store SHALL store files only as ciphertext and SHALL write no plaintext file content to the database, the file system or logs.
3. FOR ALL byte sequences, decrypting the encryption of the sequence SHALL return the original sequence, and decrypting a ciphertext with any modified byte SHALL fail (round-trip and tamper property).
4. WHEN an authorized user requests a document, THE Document_Store SHALL return the decrypted file through an authenticated route with the headers Content-Disposition attachment, X-Content-Type-Options nosniff and Cache-Control no-store.
5. THE Document_Store SHALL authorize offer letters for the linked Candidate, for Approved_HR_Users and the Company_Admin of the Offer_Organization, and for Platform_Admins when the Uploaded_Offer is in the platform admin queue.
6. THE Document_Store SHALL authorize Evidence_Files only for Platform_Admins.
7. IF decryption of a stored file fails, THEN THE Document_Store SHALL return a generic error and no partial content.

### Requirement 46: HTTP Security Headers

**User Story:** As a platform operator, I want strict browser security headers, so that script injection, clickjacking and content sniffing are blocked.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL send on every HTML response a Content-Security-Policy with a per-request nonce for scripts, object-src 'none', base-uri 'self', form-action 'self' and frame-ancestors 'none'.
2. THE OfferTrust_Portal SHALL send on every response the headers Strict-Transport-Security with max-age of at least 31536000 seconds and includeSubDomains, X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin, and a Permissions-Policy that disables camera, microphone and geolocation.
3. THE OfferTrust_Portal SHALL generate a new CSP nonce for every request from a cryptographically secure random source.

### Requirement 47: Error Handling, Configuration and Secrets

**User Story:** As a platform operator, I want safe errors and validated configuration, so that internals are not leaked and misconfiguration is caught at startup.

#### Acceptance Criteria

1. IF an unexpected error occurs while handling a request, THEN THE OfferTrust_Portal SHALL return a generic message with a request correlation identifier and no stack trace, SQL text, file path or library message.
2. WHEN an unexpected error occurs, THE OfferTrust_Portal SHALL log the error with the correlation identifier on the server, excluding passwords, tokens, keys and document contents.
3. WHEN the OfferTrust_Portal starts, THE OfferTrust_Portal SHALL validate every required environment variable against a schema.
4. IF a required environment variable is missing or invalid at startup, THEN THE OfferTrust_Portal SHALL stop with a message that names the variable without printing the variable's value.
5. THE OfferTrust_Portal SHALL keep secrets only in environment variables, with an `.env.example` file containing placeholder values as the only committed environment file.

### Requirement 48: Efficient Data Access

**User Story:** As a user, I want pages and checks to respond fast under load, so that the portal stays usable during placement season.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL define database indexes for every lookup path used by queries, including user email, session token digest, Offer_Code, Letter_Hash, Offer_Fingerprint, Offer by Candidate, Offer by Organization and status, Verification_Queue, Consent_Grant by HR_User and Candidate, Notification by recipient and read state, Fraud_Report by status, Blacklist_Entry by target, Audit_Event sequence and rate-limit key and window.
2. THE OfferTrust_Portal SHALL paginate every list with a default page size of 20 and a maximum page size of 50.
3. IF a request asks for a page size above 50, THEN THE Input_Validator SHALL reject the request with VALIDATION_ERROR.
4. THE OfferTrust_Portal SHALL compute each dashboard aggregate with a single SQL query instead of one query per row.
5. THE OfferTrust_Portal SHALL start independent data reads of a server-rendered page concurrently.
6. THE OfferTrust_Portal SHALL cache public Transparency_Dashboard aggregates for at most 60 seconds.
7. THE OfferTrust_Portal SHALL bound the database connection pool size through an environment variable with a default of 5 connections per server instance.

### Requirement 49: Accessible Interface

**User Story:** As a user with a disability, I want every page to work with keyboard and assistive technology, so that I can use the portal independently.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL meet WCAG 2.1 level AA on every page.
2. THE OfferTrust_Portal SHALL provide on every page a skip link as the first focusable element that moves focus to the main content.
3. THE OfferTrust_Portal SHALL structure every page with header, navigation, main and footer landmarks and exactly one h1 heading.
4. THE OfferTrust_Portal SHALL give every form control a programmatic label.
5. IF a form field fails validation, THEN THE OfferTrust_Portal SHALL mark the field with aria-invalid and link the error message to the field through aria-describedby.
6. WHEN an asynchronous result appears (upload outcome, verification result, unread Notification count), THE OfferTrust_Portal SHALL announce the result through an aria-live polite region.
7. THE OfferTrust_Portal SHALL convey every Verification_Status, Lifecycle_Status and Risk_Signal severity with text and an icon in addition to color.
8. THE OfferTrust_Portal SHALL make every function operable by keyboard with a visible focus indicator.
9. THE OfferTrust_Portal SHALL provide text and interface contrast of at least 4.5:1 for normal text and 3:1 for large text and interface components.
10. THE OfferTrust_Portal SHALL give every data table header cells and a caption.

### Requirement 50: Simple Interface

**User Story:** As a first-time user, I want a simple interface with plain-language explanations, so that I understand results without help.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL display next to each Verification_Status and Risk_Signal a plain-language explanation of the meaning and the next step.
2. THE OfferTrust_Portal SHALL render every page without horizontal scrolling at a viewport width of 320 CSS pixels.
3. THE OfferTrust_Portal SHALL use one consistent layout, navigation position and status label set on every page.
4. WHEN a user completes an action, THE OfferTrust_Portal SHALL display a confirmation message that names the result.

### Requirement 51: Automated Tests

**User Story:** As a developer, I want automated tests for logic, security and user journeys, so that regressions are caught before deployment.

#### Acceptance Criteria

1. THE Test_Suite SHALL include unit tests for the lifecycle state machine, Risk_Analyzer, Rule_Extractor, Offer_Code generation, Offer_Fingerprint, k-anonymity suppression, audit hashing, encryption and signing.
2. THE Test_Suite SHALL include property-based tests for every property stated in these requirements, with at least 100 generated cases per property.
3. THE Test_Suite SHALL run integration tests against PGlite with the production migrations applied.
4. THE Test_Suite SHALL include an RBAC matrix test that sends a request to every route for every role and for Visitors and asserts the expected status.
5. IF a route exists that the RBAC matrix test does not list, THEN THE Test_Suite SHALL fail.
6. THE Test_Suite SHALL include security negative tests for cross-tenant access, unknown keys, role self-assignment, missing or foreign Origin, rate limits, upload magic bytes and size, consent revocation, appeal by a non-subject, decision by the reporter, appeal resolution by the entry creator, audit table UPDATE and DELETE, and Confidential_Data in unauthenticated responses.
7. THE Test_Suite SHALL replace Gemini with a test double so that no test makes a network call to Gemini.
8. THE Test_Suite SHALL include Playwright end-to-end tests for issuance and candidate verification of the genuine, tampered and scam sample letters, the consent request, grant, read and revocation flow, the report, blacklist and appeal flow, and public verification.
9. THE Test_Suite SHALL run axe-core checks for WCAG 2.1 A and AA rules on the main pages of every role and on every public page, and SHALL fail on any violation.
10. THE Test_Suite SHALL enforce coverage thresholds in the test configuration of at least 80 percent of lines and 70 percent of branches for server code, failing the run below the thresholds.

### Requirement 52: Continuous Integration

**User Story:** As a developer, I want every push checked automatically, so that only passing code reaches the main branch and the deployment.

#### Acceptance Criteria

1. WHEN a commit is pushed or a pull request is opened, THE CI_Pipeline SHALL run format check, lint, type check, unit and integration tests with coverage, production build, end-to-end tests with axe checks, and `npm audit --omit=dev --audit-level=high`.
2. IF any CI_Pipeline step fails, THEN THE CI_Pipeline SHALL mark the run as failed.
3. IF the repository tracks an environment file other than `.env.example`, THEN THE CI_Pipeline SHALL fail.
4. THE CI_Pipeline SHALL publish the coverage report as a workflow artifact.

### Requirement 53: Documentation

**User Story:** As a judge or new developer, I want a complete README, so that I can understand, run and evaluate the portal quickly.

#### Acceptance Criteria

1. THE README SHALL contain a problem-statement coverage table that maps each checklist item to the implementing files and the tests that prove the item.
2. THE README SHALL contain an architecture diagram, the live deployment URL, setup instructions and the list of environment variables with purpose and example placeholder.
3. THE README SHALL contain a demo script with the seeded accounts per role and the steps to verify the genuine, tampered and scam sample letters.
4. THE README SHALL contain an API reference of every route with method, role and purpose.
5. IF the API reference in the README differs from the set of implemented routes, THEN THE Test_Suite SHALL fail.
6. THE README SHALL contain an AI usage disclosure that states which letter data is sent to Gemini, that AI output is advisory, how fallback works, and which AI tools were used to build the project.
7. THE README SHALL contain the Known Limitations listed in the Introduction of this document.
8. THE README SHALL report test counts, coverage percentages and performance figures only through links to CI_Pipeline runs or badges.

### Requirement 54: Seed Data and Sample Letters

**User Story:** As a judge, I want realistic demo data and sample letters, so that I can try every workflow in minutes.

#### Acceptance Criteria

1. WHEN the Seed_Script runs, THE Seed_Script SHALL create 2 Platform_Admins, at least 1 Institution with 1 Placement_Coordinator per Institution, 2 Verified_Organizations, 1 PENDING Organization, 1 Organization with an ACTIVE Blacklist_Entry, HR_Users for the Verified_Organizations, 5 Candidates, about 30 Offers across all Lifecycle_Status and Verification_Status values, PENDING_VERIFICATION Uploaded_Offers, 1 PENDING Consent_Request and 1 OPEN Appeal.
2. WHEN the Seed_Script runs on a database that already contains seed data, THE Seed_Script SHALL leave the database with the same records as after a single run (idempotence property).
3. THE Seed_Script SHALL read the demo account password from an environment variable.
4. THE Seed_Script SHALL record every seeded business action in the Audit_Log so that the seeded chain verifies as OK.
5. THE OfferTrust_Portal SHALL ship three sample PDFs: a genuine letter whose Letter_Hash equals a seeded Issued_Offer, a tampered copy of that letter with changed compensation, and a scam letter from the blacklisted Organization with payment-request and urgency text.
6. WHEN the genuine, tampered and scam sample PDFs are uploaded by the seeded addressee Candidate, THE Verification_Engine SHALL report VERIFIED, REJECTED with ISSUER_RECORD_MISMATCH, and REJECTED with BLACKLISTED_ISSUER respectively.

### Requirement 55: Deployment and Smoke Verification

**User Story:** As the team, I want the live deployment checked end to end, so that judges see a working portal with persistent data.

#### Acceptance Criteria

1. THE OfferTrust_Portal SHALL run on Vercel with a Neon PostgreSQL database and apply pending migrations before a new deployment serves traffic.
2. THE OfferTrust_Portal SHALL provide a public health route that reports application and database availability without versions, hostnames or other internals.
3. WHEN the Smoke_Script runs against a deployment URL, THE Smoke_Script SHALL check the health route, the security headers, public verification of the genuine sample letter, the Transparency_Dashboard, the Public_Blacklist_Page and a login of a seeded account.
4. IF any Smoke_Script check fails, THEN THE Smoke_Script SHALL exit with a non-zero code and name the failed check.

## Module Index

| Module | Requirements |
| --- | --- |
| Identity and Access | 1, 2, 3, 4, 5, 6 |
| Organizations and Membership | 7, 8 |
| Offer Issuance and Lifecycle | 9, 10, 11, 12, 13, 14 |
| Verification and Fraud Signals | 15, 16, 17, 18, 19 |
| AI Extraction | 20, 21, 22 |
| Consent and Other-Offer Check | 23, 24, 25, 26, 27, 28 |
| Notifications | 29 |
| Fraud Reporting, Blacklist and Appeals | 30, 31, 32, 33, 34 |
| Transparency and Dashboards | 35, 36, 37, 38, 39 |
| Audit Trail | 40, 41 |
| Security | 42, 43, 44, 45, 46, 47 |
| Efficiency | 48 |
| Accessibility | 49, 50 |
| Testing, CI, Documentation and Deployment | 51, 52, 53, 54, 55 |

## Problem Statement Traceability

| Checklist ID | Checklist item | Requirements |
| --- | --- | --- |
| E1 | Students view verified offers released by participating companies and HR | 14, 19, 35 |
| E2 | HR checks whether a candidate holds another offer and its verified compensation, with consent | 24, 25, 26, 27 |
| E3 | Companies keep authentic records of issued offers | 9, 10, 11 |
| E4 | Fake or misleading information identified and prevented | 16, 17, 19, 22, 27, 30, 35 |
| E5 | Blacklist flags candidates, HR professionals or companies in verified fraud | 32, 33, 34 |
| C1 | Registration and profile | 1 |
| C2 | Upload offer letters | 15 |
| C3 | View verified offers (company, role, CTC, fixed, variable, status) | 14 |
| C4 | Track status Offered, Accepted, Declined, Withdrawn, Joined | 12 |
| C5 | Control what HR can see | 23, 26, 27, 28 |
| C6 | Notifications on verification or updates | 29 |
| H1 | Organization verification | 2, 7, 8 |
| H2 | Issue official offer letters | 9, 10 |
| H3 | Verify candidate-submitted letters | 16, 18 |
| H4 | Check whether a candidate holds another offer | 24 |
| H5 | View authorized compensation details | 27 |
| H6 | Track and update offer status | 11, 12 |
| V1 | Document authenticity and HR/company identity verification | 2, 7, 10, 16, 17, 19 |
| V2 | Unique offer ID | 9, 10, 16 |
| V3 | Duplicate offer detection | 9, 15, 16 |
| V4 | Statuses Verified, Pending Verification, Rejected, Expired | 13, 16, 18 |
| V5 | Digital audit trail | 12, 28, 40, 41 |
| T1 | Verified offers by company and role | 35 |
| T2 | Compensation comparison for candidates | 36 |
| T3 | Dashboard for placement coordinators and admins | 37, 38 |
| T4 | No public exposure of confidential data | 19, 34, 35, 43 |
| B1 | Report fake or misleading offers | 30 |
| B2 | Investigation and review before blacklisting | 31, 32 |
| B3 | Appeals and explanations | 33 |
| B4 | Records of decisions and reasons | 31, 32, 33 |
| X1 | Secure authentication and role-based access | 3, 4, 5, 6, 42, 43, 44, 46, 47 |
| X2 | Candidate, HR, company and administrator dashboards | 38, 39 |
| X3 | Secure storage of sensitive documents | 15, 30, 45 |
| X4 | Simple, user-friendly interface | 39, 49, 50 |
| AI | Optional innovation: AI-based fraud detection and extraction of salary and company details (Gemini) | 20, 21, 22 |

## Evaluation Criteria Coverage

| Evaluator criterion | Requirements |
| --- | --- |
| Code Quality | 5, 21, 42, 47, 51, 52, 53 |
| Problem Statement Alignment | 1 to 41 (see traceability table) |
| Security | 3, 4, 5, 6, 22, 27, 40, 42, 43, 44, 45, 46, 47 |
| Efficiency | 19, 20, 44, 48 |
| Testing | 51, 52, 55 |
| Accessibility | 49, 50 |

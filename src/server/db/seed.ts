import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import { generateOfficialLetter } from "../integrations/letter-pdf";
import { generateOfferCode } from "../domain/offer-code";
import { normalizedRole, termsFingerprint } from "../domain/fingerprint";
import { env } from "../env";
import { hashPassword } from "../security/password";
import { sign } from "../security/signing";
import { bootstrapAdmins } from "../services/auth";
import { createEntry, fileAppeal } from "../services/blacklist";
import { createConsentRequest, decideConsent } from "../services/consent";
import { storeDocument } from "../services/document";
import { assignReport, createReport, decideReport } from "../services/fraud";
import { issueOffer, istDate, type IssueInput } from "../services/offers";
import type { SessionUser } from "../services/session";
import { processUpload } from "../services/upload";
import { appeals } from "./schema/fraud";
import { institutions, users } from "./schema/identity";
import { offerStatusHistory, offers } from "./schema/offers";
import { orgMemberships, organizations } from "./schema/organizations";
import type { Db } from "./client";

export const DEMO_PASSWORD = "Demo@12345!";
const GENUINE_CODE = "OT-2025-7K3M-Q9XA"; // embedded in fixtures/genuine.pdf (scripts/make-samples.ts)
const DAY = 86_400_000;
const fixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url)));

type Role = SessionUser["role"];
const PERSON: Array<[string, string, Role]> = [
  ["Priya Nair", "coordinator@demo-institute.example", "PLACEMENT_COORDINATOR"],
  ["Anil Kapoor", "companyadmin@acme.example", "COMPANY_ADMIN"],
  ["Rita Menon", "hr@acme.example", "HR"],
  ["Nikhil Rao", "newhr@acme.example", "HR"],
  ["Gita Shah", "hr@globex.example", "HR"],
  ["Ivan Petrov", "admin@initech.example", "COMPANY_ADMIN"],
  ["Quentin Hale", "recruiter@quickhire.example", "HR"],
  ["Sam Scammer", "scammer@fakejobs.example", "HR"],
  ["Asha Verma", "asha@students.example", "CANDIDATE"],
  ["Ravi Iyer", "ravi@students.example", "CANDIDATE"],
  ["Meera Das", "meera@students.example", "CANDIDATE"],
  ["Kabir Khan", "kabir@students.example", "CANDIDATE"],
  ["Nisha Patel", "nisha@students.example", "CANDIDATE"],
  ["Vikram Kulkarni", "vikram@students.example", "CANDIDATE"],
  ["Ananya Deshmukh", "ananya@students.example", "CANDIDATE"],
  ["Rohan Bhatia", "rohan@students.example", "CANDIDATE"],
  ["Kavya Reddy", "kavya@students.example", "CANDIDATE"],
  ["Tara Joshi", "student@sample-college.example", "CANDIDATE"],
];
const ORGS = [
  ["acme", "Acme Technologies", "acme.example", "VERIFIED", "companyadmin@acme.example"],
  ["globex", "Globex Systems", "globex.example", "VERIFIED", "hr@globex.example"],
  ["initech", "Initech Labs", "initech.example", "PENDING", "admin@initech.example"],
  [
    "quickhire",
    "QuickHire Careers",
    "quickhire.example",
    "VERIFIED",
    "recruiter@quickhire.example",
  ],
] as const;
// [org, role, count, base CTC]: >= 5 distinct registered candidates shows real stats, fewer is suppressed (k = 5).
const GROUPS = [
  ["acme", "Software Engineer", 5, 1_200_000],
  ["acme", "Data Analyst", 5, 900_000],
  ["acme", "Product Manager", 3, 1_800_000],
  ["globex", "Software Engineer", 6, 1_300_000],
  ["globex", "QA Engineer", 3, 700_000],
  ["quickhire", "Data Entry Executive", 2, 4_800_000],
] as const;
// Named candidates get specific offers (org, role, index within group); the rest go to placeholder emails.
const NAMED: Record<string, string> = {
  "globex|Software Engineer|0": "asha@students.example", // OFFERED: e2e accepts it
  "acme|Data Analyst|0": "ravi@students.example",
  "globex|Software Engineer|1": "ravi@students.example",
  "globex|QA Engineer|0": "meera@students.example",
  "globex|QA Engineer|1": "kabir@students.example",
  "acme|Software Engineer|0": "nisha@students.example",
  "acme|Software Engineer|1": "vikram@students.example",
  "acme|Software Engineer|2": "ananya@students.example",
  "acme|Software Engineer|3": "rohan@students.example",
  "acme|Software Engineer|4": "kavya@students.example",
  "globex|Software Engineer|2": "nisha@students.example",
  "globex|Software Engineer|3": "vikram@students.example",
  "globex|Software Engineer|4": "ananya@students.example",
  "globex|Software Engineer|5": "rohan@students.example",
  "quickhire|Data Entry Executive|0": "meera@students.example",
};
const LIFECYCLE: Record<string, "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "JOINED"> = {
  "acme|Data Analyst|0": "ACCEPTED",
  "acme|Software Engineer|0": "DECLINED",
  "globex|Software Engineer|2": "JOINED",
  "acme|Data Analyst|1": "WITHDRAWN",
};

/** Idempotent: a second run changes nothing. Never logs the password. */
export async function seedDemo(db: Db, opts: { password: string; now?: Date }) {
  const now = opts.now ?? new Date();
  const signingKey = env.SIGNING_PRIVATE_KEY;
  if (!signingKey) throw new Error("SIGNING_PRIVATE_KEY is required to seed");
  await bootstrapAdmins(db, ["admin@offertrust.demo", "admin2@offertrust.demo"], opts.password);
  const [seeded] = await db.select({ id: appeals.id }).from(appeals).limit(1);
  if (seeded) return { seeded: false };

  const asActor = async (email: string): Promise<SessionUser> => {
    const [u] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`);
    return {
      id: u.id,
      role: u.role,
      fullName: u.fullName,
      email: u.email,
      institutionId: u.institutionId,
      status: u.status,
    };
  };
  const admin = await asActor("admin@offertrust.demo");

  // Institutions and users (direct inserts: registration needs a verified org for HR).
  const inst: Record<string, string> = {};
  for (const name of ["Demo Institute of Technology", "Sample College of Engineering"]) {
    await db.insert(institutions).values({ name }).onConflictDoNothing();
    const [row] = await db.select().from(institutions).where(eq(institutions.name, name));
    inst[name] = row.id;
  }
  const passwordHash = await hashPassword(opts.password);
  for (const [fullName, email, role] of PERSON) {
    const sample = email.includes("sample-college");
    await db
      .insert(users)
      .values({
        role,
        fullName,
        email,
        passwordHash,
        institutionId:
          role === "CANDIDATE" || role === "PLACEMENT_COORDINATOR"
            ? inst[sample ? "Sample College of Engineering" : "Demo Institute of Technology"]
            : undefined,
        academicProgram: role === "CANDIDATE" ? "B.Tech Computer Science" : undefined,
        graduationYear: role === "CANDIDATE" ? 2026 : undefined,
      })
      .onConflictDoNothing();
  }

  // Organizations and memberships.
  const org: Record<string, string> = {};
  for (const [key, legalName, emailDomain, status, adminEmail] of ORGS) {
    const adminUser = await asActor(adminEmail);
    const decided = status === "VERIFIED";
    const [row] = await db
      .insert(organizations)
      .values({
        legalName,
        emailDomain,
        website: `https://${emailDomain}`,
        status,
        dnsToken: randomBytes(16).toString("hex"),
        adminUserId: adminUser.id,
        decidedBy: decided ? admin.id : undefined,
        decidedAt: decided ? now : undefined,
      })
      .onConflictDoNothing()
      .returning({ id: organizations.id });
    org[key] =
      row?.id ??
      (await db.select().from(organizations).where(eq(organizations.emailDomain, emailDomain)))[0]
        .id;
  }
  const member = async (orgKey: string, email: string, status: "APPROVED" | "PENDING") => {
    const u = await asActor(email);
    await db
      .insert(orgMemberships)
      .values({ orgId: org[orgKey], userId: u.id, status })
      .onConflictDoNothing();
  };
  await member("acme", "hr@acme.example", "APPROVED");
  await member("acme", "newhr@acme.example", "PENDING");
  await member("globex", "hr@globex.example", "APPROVED");
  await member("quickhire", "recruiter@quickhire.example", "APPROVED");
  await member("quickhire", "scammer@fakejobs.example", "APPROVED");

  // Offers issued through the real service (fingerprint, code, letter, signature).
  const hrOf: Record<string, SessionUser> = {
    acme: await asActor("hr@acme.example"),
    globex: await asActor("hr@globex.example"),
    quickhire: await asActor("recruiter@quickhire.example"),
  };
  const joiningDate = istDate(new Date(now.getTime() + 30 * DAY));
  const validUntil = istDate(new Date(now.getTime() + 20 * DAY));
  const scammerOffer: IssueInput = {
    candidateEmail: "meera@students.example",
    candidateName: "Meera Das",
    roleTitle: "Remote Typist",
    ctcTotal: 3_000_000,
    ctcFixed: 3_000_000,
    ctcVariable: 0,
    joiningDate,
    validUntil,
  };
  const issued: Record<string, { id: string; publicCode: string }> = {};
  for (const [key, role, n, base] of GROUPS) {
    for (let i = 0; i < n; i++) {
      const id = `${key}|${role}|${i}`;
      const ctcFixed = Math.round((base + i * 50_000) * 0.8);
      const ctcTotal = base + i * 50_000;
      issued[id] = await issueOffer(
        db,
        hrOf[key],
        {
          candidateEmail:
            NAMED[id] ??
            `cand${i + 1}.${key}.${normalizedRole(role).replace(/\W+/g, "")}@students.example`,
          candidateName: NAMED[id] ? NAMED[id].split("@")[0] : `Candidate ${i + 1}`,
          roleTitle: role,
          ctcTotal,
          ctcFixed,
          ctcVariable: ctcTotal - ctcFixed,
          joiningDate,
          validUntil,
          workLocation: "Bengaluru",
        },
        now,
      );
    }
  }
  const scammerIssued = await issueOffer(
    db,
    await asActor("scammer@fakejobs.example"),
    scammerOffer,
    now,
  );
  const setLifecycle = async (id: string, next: string) => {
    const [o] = await db.select().from(offers).where(eq(offers.id, id));
    await db
      .update(offers)
      .set({ lifecycleStatus: next as "ACCEPTED" })
      .where(eq(offers.id, id));
    await db
      .insert(offerStatusHistory)
      .values({ offerId: id, previousStatus: o.lifecycleStatus, newStatus: next, note: "seed" });
  };
  for (const [id, next] of Object.entries(LIFECYCLE)) await setLifecycle(issued[id].id, next);
  // One expired issued offer: stays out of transparency stats.
  await db
    .update(offers)
    .set({ verificationStatus: "EXPIRED" })
    .where(eq(offers.id, issued["acme|Product Manager|2"].id));

  // The committed sample letter, injected as an issued Acme offer to asha.
  const genuine = fixture("genuine.pdf");
  const [genuineDoc, letterHash] = [
    await storeDocument(db, { bytes: genuine, mime: "application/pdf", kind: "OFFER_LETTER" }),
    createHash("sha256").update(genuine).digest("hex"),
  ];
  const created = new Date("2025-06-02T06:00:00Z");
  const asha = await asActor("asha@students.example");
  // valid_until is far out so the expiry sweep keeps this demo offer VERIFIED.
  const genuineTerms = {
    ctcTotal: 1_250_000,
    joiningDate: istDate(new Date(now.getTime() + 30 * DAY)),
  };
  await db.insert(offers).values({
    publicCode: GENUINE_CODE,
    orgId: org.acme,
    candidateId: asha.id,
    candidateEmail: asha.email,
    roleTitle: "Software Engineer",
    normalizedRole: normalizedRole("Software Engineer"),
    ctcTotal: genuineTerms.ctcTotal,
    ctcFixed: 900_000,
    ctcVariable: 350_000,
    joiningDate: genuineTerms.joiningDate,
    validUntil: istDate(new Date(now.getTime() + 365 * DAY)),
    workLocation: "Bengaluru",
    lifecycleStatus: "OFFERED",
    verificationStatus: "VERIFIED",
    source: "ISSUED",
    issuerUserId: hrOf.acme.id,
    termsFingerprint: termsFingerprint({
      orgId: org.acme,
      candidateEmail: asha.email,
      role: "Software Engineer",
      ctc: genuineTerms.ctcTotal,
      joiningDate: genuineTerms.joiningDate,
    }),
    documentId: genuineDoc.id,
    letterHash,
    signature: sign(
      {
        offerCode: GENUINE_CODE,
        letterHash,
        organizationId: org.acme,
        issueDate: istDate(created),
      },
      signingKey,
    ),
    createdAt: created,
  });

  // An HR-verified upload and a rejected upload (direct rows, no document).
  const uploaded = (o: Partial<typeof offers.$inferInsert>) =>
    db.insert(offers).values({
      publicCode: generateOfferCode(now.getUTCFullYear()),
      source: "UPLOADED",
      roleTitle: "Software Engineer",
      normalizedRole: "software engineer",
      ctcTotal: 1_100_000,
      ctcFixed: 800_000,
      ctcVariable: 300_000,
      verificationStatus: "VERIFIED",
      ...o,
    });
  const ravi = await asActor("ravi@students.example");
  await uploaded({
    orgId: org.acme,
    candidateId: ravi.id,
    candidateEmail: ravi.email,
    reviewedBy: hrOf.acme.id,
    reviewedAt: now,
  });
  await uploaded({
    candidateId: ravi.id,
    candidateEmail: ravi.email,
    verificationStatus: "REJECTED",
    rejectionReason: "Seed example: letter could not be matched to any organization",
  });

  // Pending uploads through the real pipeline: one routed to Acme HR, one unrouted (admin queue).
  const letter = (o: Parameters<typeof generateOfficialLetter>[0]) => generateOfficialLetter(o);
  const base = {
    hrName: "Rita Menon",
    candidateName: "Nisha Patel",
    candidateEmail: "nisha@students.example",
    roleTitle: "Backend Developer",
    ctcTotal: 1_000_000,
    ctcFixed: 800_000,
    ctcVariable: 200_000,
    joiningDate,
    validUntil,
    workLocation: "Pune",
    issueDate: istDate(now),
    verifyUrl: "https://example.invalid/none",
  };
  const nisha = await asActor("nisha@students.example");
  await processUpload(
    db,
    { id: nisha.id, email: nisha.email },
    await letter({
      ...base,
      offerCode: `EXTERNAL-${randomBytes(6).toString("hex")}`,
      organizationName: "Acme Technologies",
      organizationDomain: "acme.example",
      hrEmail: "hr@acme.example",
    }),
  );
  await processUpload(
    db,
    { id: nisha.id, email: nisha.email },
    await letter({
      ...base,
      offerCode: `EXTERNAL-${randomBytes(6).toString("hex")}`,
      hrName: "Una Reyes",
      organizationName: "Umbrella Logistics",
      organizationDomain: "umbrella.example",
      hrEmail: "una@umbrella.example",
    }),
  );

  // Consent: one PENDING request (acme -> asha), one ACTIVE grant (globex -> ravi).
  await createConsentRequest(db, hrOf.acme, {
    candidateEmail: asha.email,
    fields: ["company", "role", "ctc"],
    purpose: "Confirming competing offers to plan our recruitment.",
    expiresInDays: 14,
  });
  const globexReq = await createConsentRequest(db, hrOf.globex, {
    candidateEmail: ravi.email,
    fields: ["company", "role", "ctc"],
    purpose: "Confirming competing offers to plan our recruitment.",
    expiresInDays: 14,
  });
  const raviOffers = await db
    .select({ id: offers.id })
    .from(offers)
    .where(and(eq(offers.candidateId, ravi.id), eq(offers.source, "ISSUED")));
  await decideConsent(db, ravi, globexReq.id, {
    decision: "APPROVE",
    offerIds: raviOffers.map((o) => o.id),
    fields: ["company", "role"],
  });

  // Blacklist: QuickHire (org), scammer (HR, under appeal), kabir (candidate).
  const decide = async (
    reporter: SessionUser,
    subjectType: "ORGANIZATION" | "HR_USER" | "CANDIDATE_USER",
    subjectRef: string,
    category: "FAKE_OFFER" | "PAYMENT_REQUEST" | "MISLEADING_INFORMATION",
    description: string,
    reason: string,
  ) => {
    const r = await createReport(
      db,
      reporter,
      { subjectType, subjectRef, category, description },
      null,
    );
    await assignReport(db, admin, r.id);
    await decideReport(db, admin, r.id, "SUBSTANTIATED", reason);
    return createEntry(db, admin, { reportId: r.id, reason });
  };
  const hrScammer = await asActor("scammer@fakejobs.example");
  const kabir = await asActor("kabir@students.example");
  const meera = await asActor("meera@students.example");
  const globexHr = hrOf.globex;
  await decide(
    asha,
    "ORGANIZATION",
    org.quickhire,
    "PAYMENT_REQUEST",
    "Asked for a security deposit before joining.",
    "Confirmed advance-fee scam",
  );
  const hrEntry = await decide(
    meera,
    "HR_USER",
    hrScammer.id,
    "FAKE_OFFER",
    "Offer letter from a recruiter who does not exist.",
    "Impersonated a recruiter",
  );
  await decide(
    globexHr,
    "CANDIDATE_USER",
    kabir.id,
    "MISLEADING_INFORMATION",
    "Submitted a forged experience certificate.",
    "Forged documents",
  );
  await fileAppeal(
    db,
    hrScammer,
    {
      blacklistEntryId: hrEntry.id,
      explanation: "Seed example: I was misidentified, please review.",
    },
    null,
  );
  void scammerIssued;
  return { seeded: true };
}

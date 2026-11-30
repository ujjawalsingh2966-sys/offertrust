import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { schema, type Db } from "../../src/server/db/client";
import { generateOfficialLetter, type LetterInput } from "../../src/server/integrations/letter-pdf";
import { sign } from "../../src/server/security/signing";
import { istDate } from "../../src/server/services/offers";
import { makeOrg, makeUser } from "./test-db";

export const ORIGIN = "http://localhost:3000";
export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export const letterInput = (o: Partial<LetterInput> = {}): LetterInput => ({
  offerCode: "OT-2026-ABCD-EF12",
  organizationName: "Acme Technologies Private Limited",
  organizationDomain: "acme.example",
  hrName: "Rita Menon",
  hrEmail: "rita.menon@acme.example",
  candidateName: "Priya Sharma",
  candidateEmail: "priya@student.example",
  roleTitle: "Software Engineer",
  ctcTotal: 1250000,
  ctcFixed: 900000,
  ctcVariable: 350000,
  joiningDate: "2026-07-01",
  validUntil: "2026-06-30",
  workLocation: "Bengaluru",
  issueDate: "2026-06-02",
  verifyUrl: "https://offertrust.example/verify",
  ...o,
});

/** Verified org with an approved HR, plus a candidate; `domain` is the org email domain used in letters. */
export async function seedOrg(
  db: Db,
  domain = "acme.example",
  legalName = "Acme Technologies Private Limited",
) {
  const org = await makeOrg(db, { status: "VERIFIED", emailDomain: domain, legalName });
  const hr = await makeUser(db, { role: "HR", email: `rita.menon@${domain}` });
  await db
    .insert(schema.orgMemberships)
    .values({ orgId: org.id, userId: hr.id, status: "APPROVED" });
  return { org, hr };
}

/** Inserts an ISSUED offer for `pdf` as the OFFERS service would (hash + Ed25519 signature). */
export async function insertIssued(
  db: Db,
  o: {
    pdf: Uint8Array;
    code: string;
    orgId: string;
    candidateEmail: string;
    candidateId?: string;
    key: string;
  },
) {
  const [row] = await db
    .insert(schema.offers)
    .values({
      publicCode: o.code,
      orgId: o.orgId,
      candidateId: o.candidateId,
      candidateEmail: o.candidateEmail,
      roleTitle: "Software Engineer",
      ctcTotal: 1250000,
      ctcFixed: 900000,
      ctcVariable: 350000,
      verificationStatus: "VERIFIED",
      source: "ISSUED",
      letterHash: sha256(o.pdf),
    })
    .returning();
  const signature = sign(
    {
      offerCode: o.code,
      letterHash: sha256(o.pdf),
      organizationId: o.orgId,
      issueDate: istDate(row.createdAt),
    },
    o.key,
  );
  await db.update(schema.offers).set({ signature }).where(eq(schema.offers.id, row.id));
  return { ...row, signature };
}

export const uploadRequest = (
  bytes: Uint8Array,
  token = "t",
  extra: Record<string, string> = {},
) => {
  const form = new FormData();
  form.set("file", new File([bytes as BlobPart], "offer.pdf", { type: "application/pdf" }));
  return new Request(`${ORIGIN}/api/uploads`, {
    method: "POST",
    headers: { origin: ORIGIN, cookie: `session=${token}`, ...extra },
    body: form,
  });
};

export { generateOfficialLetter };

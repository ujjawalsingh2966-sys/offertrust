import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createTestDb, makeUser } from "../helpers/test-db";
import { processUpload } from "../../src/server/services/upload";
import { getOffer } from "../../src/server/services/offers";
import { publicVerify } from "../../src/server/services/verify";
import { schema } from "../../src/server/db/client";
import { eq } from "drizzle-orm";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
async function letter(extra: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  [
    "Company: Fictional Labs",
    "Role: Engineer",
    "Annual CTC: INR 720000",
    "Fixed pay: INR 50000 monthly",
    "Variable pay: INR 120000 per annum",
    "Dear Example Candidate, this fictional offer contains standard employment terms.",
    "This shared template is not evidence of fraud and requires issuer review.",
    extra,
  ].forEach((line, i) => page.drawText(line, { x: 30, y: 750 - i * 30, size: 10, font }));
  return pdf.save();
}
it("persists source pages and provenance, annualizes pay, and keeps reports private", async () => {
  const actor = await makeUser(t.db);
  const outcome = await processUpload(t.db, actor, await letter("First document version"));
  const detail = await getOffer(t.db, actor, outcome.id);
  expect(detail.ctcFixed).toBe(600000);
  expect(detail.analysisReport?.compensation.recurringAnnual).toBe(720000);
  expect(detail.analysisReport?.provenance.failure).toBe("NOT_CONFIGURED");
  expect(detail.analysisReport?.evidence.find((x) => x.field === "fixed")).toMatchObject({
    page: 1,
    located: true,
  });
  const stranger = await makeUser(t.db);
  await expect(getOffer(t.db, stranger, outcome.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(JSON.stringify(await publicVerify(t.db, { code: outcome.publicCode }))).not.toMatch(
    /720000|evidence|compensation|shingles/,
  );
  const second = await processUpload(t.db, actor, await letter("Second document version"));
  expect((await getOffer(t.db, actor, second.id)).analysisReport?.nearDuplicate).toBe(true);
  expect(second.status).toBe("PENDING_VERIFICATION");
});
it("does not reveal another candidate's registered compensation through a copied code", async () => {
  const victim = await makeUser(t.db);
  const actor = await makeUser(t.db);
  await t.db.insert(schema.offers).values({
    publicCode: "OT-2026-ABCD-EFGH",
    source: "ISSUED",
    candidateId: victim.id,
    candidateEmail: victim.email,
    ctcTotal: 9999999,
    verificationStatus: "VERIFIED",
  });
  const out = await processUpload(t.db, actor, await letter("Offer Code: OT-2026-ABCD-EFGH"));
  const [row] = await t.db.select().from(schema.offers).where(eq(schema.offers.id, out.id));
  expect(row.analysisReport?.issuerComparison).toEqual({ status: "UNAVAILABLE", differences: [] });
  expect(JSON.stringify(row.analysisReport)).not.toContain("9999999");
});

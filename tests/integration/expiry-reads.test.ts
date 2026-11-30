import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});
import { eq } from "drizzle-orm";
import { schema } from "../../src/server/db/client";
import { publicVerify } from "../../src/server/services/verify";
import { getTransparency } from "../../src/server/services/transparency";
import { createTestDb } from "../helpers/test-db";
import {
  generateOfficialLetter,
  insertIssued,
  letterInput,
  seedOrg,
  sha256,
} from "../helpers/upload-fixtures";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());

it("public verification expires an offer at IST day rollover and audits it only once", async () => {
  const { org } = await seedOrg(t.db, "expiry.example", "Expiry Test");
  const code = "OT-2035-XXXX-1111";
  const pdf = await generateOfficialLetter(letterInput({ offerCode: code }));
  const issued = await insertIssued(t.db, {
    pdf,
    code,
    orgId: org.id,
    candidateEmail: "private@candidate.example",
    key: process.env.SIGNING_PRIVATE_KEY!,
  });
  await t.db
    .update(schema.offers)
    .set({ validUntil: "2035-12-31" })
    .where(eq(schema.offers.id, issued.id));
  const hash = { sha256: sha256(pdf) };
  expect((await publicVerify(t.db, hash, undefined, new Date("2035-12-31T18:29:59Z"))).status).toBe(
    "VERIFIED",
  );
  expect(await publicVerify(t.db, hash, undefined, new Date("2035-12-31T18:30:00Z"))).toMatchObject(
    { status: "EXPIRED", signatureValid: true },
  );
  await publicVerify(t.db, hash, undefined, new Date("2035-12-31T18:31:00Z"));
  const events = await t.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.targetId, issued.id));
  expect(events.filter((event) => event.action === "OFFER_EXPIRED")).toHaveLength(1);
});
it("transparency excludes an expired offer even before a candidate reads it", async () => {
  const { org } = await seedOrg(t.db, "old-expiry.example", "Old Expiry Test");
  await t.db.insert(schema.offers).values({
    publicCode: "OT-2000-XXXX-2222",
    source: "ISSUED",
    verificationStatus: "VERIFIED",
    lifecycleStatus: "OFFERED",
    validUntil: "2000-01-01",
    orgId: org.id,
    roleTitle: "Engineer",
    ctcTotal: 100000,
    ctcFixed: 80000,
    ctcVariable: 20000,
  });
  const result = await getTransparency(t.db);
  expect(result.totals.verifiedOffers).toBe(0);
  expect(result.byCompanyRole).toEqual([]);
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";
import { schema } from "../../src/server/db/client";
import { publicVerify } from "../../src/server/services/verify";
import { processUpload } from "../../src/server/services/upload";
import { checkOtherOffers } from "../../src/server/services/consent";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.close();
});
describe("review trust regressions", () => {
  it("never reports invalid signatures as verified", async () => {
    const org = await makeOrg(t.db, { status: "VERIFIED" });
    await t.db.insert(schema.offers).values({
      publicCode: "REVIEW-BAD-SIG",
      orgId: org.id,
      source: "ISSUED",
      verificationStatus: "VERIFIED",
      letterHash: "1".repeat(64),
      signature: "invalid",
      validUntil: "2030-01-01",
    });
    const r = await publicVerify(t.db, { code: "REVIEW-BAD-SIG" }, "invalid-key");
    expect(r.status).toBe("INTEGRITY_FAILED");
    expect(r.signatureValid).toBe(false);
  });
  it("returns one receipt for simultaneous identical candidate uploads", async () => {
    const user = await makeUser(t.db);
    const bytes = readFileSync("fixtures/genuine.pdf");
    const results = await Promise.all([
      processUpload(t.db, user, bytes),
      processUpload(t.db, user, bytes),
    ]);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
  });
  it("does not reveal other offers for a newly registered candidate", async () => {
    const org = await makeOrg(t.db, { status: "VERIFIED" });
    const other = await makeOrg(t.db, { status: "VERIFIED" });
    const hr = await makeUser(t.db, { role: "HR" });
    const cand = await makeUser(t.db);
    expect(cand.privacyDiscoverable).toBe(false);
    await t.db
      .insert(schema.orgMemberships)
      .values({ orgId: org.id, userId: hr.id, status: "APPROVED" });
    await t.db.insert(schema.offers).values(
      [org, other].map((o, i) => ({
        publicCode: `REVIEW-EXISTENCE-${i}`,
        orgId: o.id,
        candidateId: cand.id,
        source: "ISSUED" as const,
        verificationStatus: "VERIFIED" as const,
        validUntil: "2030-01-01",
      })),
    );
    expect(await checkOtherOffers(t.db, hr, cand.email)).toEqual({
      candidateKnown: false,
      verifiedOtherOffers: null,
    });
  });
});

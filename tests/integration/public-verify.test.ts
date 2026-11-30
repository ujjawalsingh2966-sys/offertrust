import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// env.ts parses process.env at import time, so the keys must exist before any import runs.
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});
import { POST as verifyRoute } from "../../src/app/api/public/verify/route";
import { schema, type Db } from "../../src/server/db/client";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { call } from "../helpers/http";
import { createTestDb, makeUser } from "../helpers/test-db";
import {
  generateOfficialLetter,
  insertIssued,
  letterInput,
  seedOrg,
  sha256,
} from "../helpers/upload-fixtures";

const { offers, blacklistEntries, fraudReports } = schema;
const KEY = process.env.SIGNING_PRIVATE_KEY!;
let db: Db;
let close: () => Promise<void>;
let allow = true;
const post = (body: unknown) => call(verifyRoute, "POST", "/api/public/verify", body);

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  setTestDeps({
    db,
    appOrigin: () => "http://localhost:3000",
    rateLimit: async () => (allow ? { allow: true } : { allow: false, retryAfterSeconds: 30 }),
  });
});
afterAll(async () => {
  resetTestDeps();
  await close();
});

describe("POST /api/public/verify", () => {
  it("verifies an issued letter with a valid signature and leaks no private fields", async () => {
    const { org } = await seedOrg(db, "pv.example", "PV Works Private Limited");
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-PVPV-0001" }));
    await insertIssued(db, {
      pdf,
      code: "OT-2026-PVPV-0001",
      orgId: org.id,
      candidateEmail: "secret.person@student.example",
      key: KEY,
    });
    const res = await post({ sha256: sha256(pdf), code: "OT-2026-PVPV-0001" });
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body).toMatchObject({
      status: "VERIFIED",
      issuer: { name: "PV Works Private Limited", blacklisted: false },
      role: "Software Engineer",
      signatureValid: true,
    });
    expect(Object.keys(body).sort()).toEqual([
      "issuedOn",
      "issuer",
      "role",
      "signatureValid",
      "status",
    ]);
    expect(text).not.toMatch(/ctc|email|candidate|secret\.person|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("reports a tampered signature as signatureValid=false", async () => {
    const { org } = await seedOrg(db, "pv2.example", "PV Two Private Limited");
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-PVPV-0002" }));
    const row = await insertIssued(db, {
      pdf,
      code: "OT-2026-PVPV-0002",
      orgId: org.id,
      candidateEmail: "a@b.example",
      key: KEY,
    });
    await db
      .update(offers)
      .set({ signature: Buffer.alloc(64, 1).toString("base64") })
      .where(eq(offers.id, row.id));
    expect((await (await post({ sha256: sha256(pdf) })).json()).signatureValid).toBe(false);
  });

  it("returns CODE_HASH_MISMATCH for a known code with a different hash, NOT_REGISTERED otherwise", async () => {
    const { org } = await seedOrg(db, "pv3.example", "PV Three Private Limited");
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-PVPV-0003" }));
    await insertIssued(db, {
      pdf,
      code: "OT-2026-PVPV-0003",
      orgId: org.id,
      candidateEmail: "a@b.example",
      key: KEY,
    });
    const other = sha256(new TextEncoder().encode("altered"));
    expect(await (await post({ sha256: other, code: "OT-2026-PVPV-0003" })).json()).toMatchObject({
      status: "CODE_HASH_MISMATCH",
    });
    expect(await (await post({ sha256: other })).json()).toEqual({ status: "NOT_REGISTERED" });
    expect(await (await post({ sha256: other, code: "OT-2026-NNNN-0000" })).json()).toEqual({
      status: "NOT_REGISTERED",
    });
  });

  it("reports EXPIRED and the blacklist state of the issuer, including under appeal", async () => {
    const { org } = await seedOrg(db, "pv4.example", "PV Four Private Limited");
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-PVPV-0004" }));
    const row = await insertIssued(db, {
      pdf,
      code: "OT-2026-PVPV-0004",
      orgId: org.id,
      candidateEmail: "a@b.example",
      key: KEY,
    });
    await db.update(offers).set({ verificationStatus: "EXPIRED" }).where(eq(offers.id, row.id));
    const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
    const [report] = await db
      .insert(fraudReports)
      .values({
        reporterId: admin.id,
        subjectType: "ORGANIZATION",
        subjectRef: org.id,
        category: "FAKE_OFFER",
        description: "x",
      })
      .returning();
    const [entry] = await db
      .insert(blacklistEntries)
      .values({
        fraudReportId: report.id,
        subjectType: "ORGANIZATION",
        subjectId: org.id,
        reason: "r",
        createdBy: admin.id,
      })
      .returning();
    expect(await (await post({ sha256: sha256(pdf) })).json()).toMatchObject({
      status: "RESTRICTED",
      issuer: { blacklisted: true },
    });
    await db
      .update(blacklistEntries)
      .set({ status: "UNDER_APPEAL" })
      .where(eq(blacklistEntries.id, entry.id));
    expect((await (await post({ sha256: sha256(pdf) })).json()).issuer).toMatchObject({
      blacklisted: true,
      underAppeal: true,
    });
  });

  it("verifies by code alone without exposing candidate or compensation fields", async () => {
    const res = await post({ code: "ot-2026-pvpv-0001" });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ status: "VERIFIED", signatureValid: true });
    expect(text).not.toMatch(/ctc|email|candidate|secret\.person|password/i);
    expect((await post({})).status).toBe(400);
    expect((await post({ code: "not-an-offer" })).status).toBe(400);
  });
  it("validates input strictly and rate limits", async () => {
    expect((await post({ sha256: "ABC" })).status).toBe(400);
    expect((await post({ sha256: "a".repeat(64), extra: 1 })).status).toBe(400);
    allow = false;
    const res = await post({ sha256: "a".repeat(64) });
    allow = true;
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
  });
});

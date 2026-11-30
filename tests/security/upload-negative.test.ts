import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// env.ts parses process.env at import time, so the keys must exist before any import runs.
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  delete process.env.GEMINI_API_KEY;
});
import { POST as reassignRoute } from "../../src/app/api/admin/review/[id]/reassign/route";
import { GET as hrQueue } from "../../src/app/api/review/queue/route";
import { POST as verifyRoute } from "../../src/app/api/review/[id]/verify/route";
import { POST as uploadRoute } from "../../src/app/api/uploads/route";
import { schema, type Db } from "../../src/server/db/client";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import type { SessionUser } from "../../src/server/services/session";
import { createTestDb, makeUser } from "../helpers/test-db";
import {
  generateOfficialLetter,
  letterInput,
  seedOrg,
  uploadRequest,
} from "../helpers/upload-fixtures";

const { offers, fraudReports, blacklistEntries } = schema;
const ORIGIN = "http://localhost:3000";
let db: Db;
let close: () => Promise<void>;
let limited = false;
const sessions = new Map<string, SessionUser>();
const tokenFor = (u: object) => {
  const t = `tok-${(u as { id: string }).id}`;
  sessions.set(t, u as SessionUser);
  return t;
};
const offerCount = async () => (await db.select({ n: count() }).from(offers))[0].n;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  setTestDeps({
    db,
    appOrigin: () => ORIGIN,
    getSessionUser: async (t) => sessions.get(t) ?? null,
    rateLimit: async () => (limited ? { allow: false, retryAfterSeconds: 30 } : { allow: true }),
  });
});
afterAll(async () => {
  resetTestDeps();
  await close();
});

describe("upload negative cases", () => {
  it("rejects a non-PDF named .pdf with 400 and stores nothing", async () => {
    const cand = await makeUser(db);
    const before = await offerCount();
    const res = await uploadRoute(
      uploadRequest(new TextEncoder().encode("MZ not a pdf at all"), tokenFor(cand)),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    expect(await offerCount()).toBe(before);
  });

  it("rejects a file over 4 MB with 413", async () => {
    const cand = await makeUser(db);
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set(new TextEncoder().encode("%PDF-1.4"));
    const res = await uploadRoute(uploadRequest(big, tokenFor(cand)));
    expect(res.status).toBe(413);
  });

  it("rejects a declared oversize request before buffering", async () => {
    const cand = await makeUser(db);
    const res = await uploadRoute(
      uploadRequest(new Uint8Array(10), tokenFor(cand), {
        "content-length": String(50 * 1024 * 1024),
      }),
    );
    expect(res.status).toBe(413);
  });

  it("rejects a missing file and a PDF-magic file that cannot be parsed", async () => {
    const cand = await makeUser(db);
    const empty = new Request(`${ORIGIN}/api/uploads`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: `session=${tokenFor(cand)}` },
      body: new FormData(),
    });
    expect((await uploadRoute(empty)).status).toBe(400);
    expect(
      (
        await uploadRoute(
          uploadRequest(new TextEncoder().encode("%PDF-1.4 garbage"), tokenFor(cand)),
        )
      ).status,
    ).toBe(400);
  });

  it("forbids a blacklisted candidate", async () => {
    const cand = await makeUser(db);
    const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
    const [report] = await db
      .insert(fraudReports)
      .values({
        reporterId: admin.id,
        subjectType: "CANDIDATE_USER",
        subjectRef: cand.id,
        category: "OTHER",
        description: "x",
      })
      .returning();
    await db.insert(blacklistEntries).values({
      fraudReportId: report.id,
      subjectType: "CANDIDATE_USER",
      subjectId: cand.id,
      reason: "r",
      createdBy: admin.id,
    });
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-NEGA-0001" }));
    expect((await uploadRoute(uploadRequest(pdf, tokenFor(cand)))).status).toBe(403);
  });

  it("enforces the upload rate limit with Retry-After", async () => {
    const cand = await makeUser(db);
    limited = true;
    const res = await uploadRoute(uploadRequest(new Uint8Array(10), tokenFor(cand)));
    limited = false;
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("rejects missing session, wrong role and missing Origin", async () => {
    const cand = await makeUser(db);
    const hr = await makeUser(db, { role: "HR" });
    const pdf = await generateOfficialLetter(letterInput({ offerCode: "OT-2026-NEGA-0002" }));
    expect((await uploadRoute(uploadRequest(pdf, "nobody"))).status).toBe(401);
    expect((await uploadRoute(uploadRequest(pdf, tokenFor(hr)))).status).toBe(403);
    const noOrigin = uploadRequest(pdf, tokenFor(cand));
    const res = await uploadRoute(
      new Request(noOrigin.url, {
        method: "POST",
        headers: { cookie: `session=${tokenFor(cand)}` },
        body: await noOrigin.formData(),
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("review negative cases", () => {
  it("keeps other orgs' HR, admins and candidates away from verify/reassign/queues", async () => {
    const a = await seedOrg(db, "na.example", "NA Works Private Limited");
    const b = await seedOrg(db, "nb.example", "NB Works Private Limited");
    const cand = await makeUser(db);
    const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
    const pdf = await generateOfficialLetter(
      letterInput({
        offerCode: "EXT-2026-NEGB-0001",
        organizationName: "NA Works Private Limited",
        organizationDomain: "na.example",
        hrEmail: "hr@na.example",
      }),
    );
    const { id } = await (await uploadRoute(uploadRequest(pdf, tokenFor(cand)))).json();
    const ctx = { params: Promise.resolve({ id }) };
    const post = (h: typeof verifyRoute, who: object, body: unknown) =>
      h(
        new Request("http://x", {
          method: "POST",
          headers: { origin: ORIGIN, cookie: `session=${tokenFor(who)}` },
          body: JSON.stringify(body),
        }),
        ctx,
      );
    const comp = { ctcTotal: 1000000, ctcFixed: 800000, ctcVariable: 200000 };

    expect((await post(verifyRoute, b.hr, comp)).status).toBe(404);
    expect((await post(verifyRoute, admin, comp)).status).toBe(403);
    expect((await post(verifyRoute, cand, comp)).status).toBe(403);
    expect((await post(reassignRoute, a.hr, { orgId: b.org.id })).status).toBe(403);
    expect((await post(verifyRoute, a.hr, { ...comp, status: "VERIFIED" })).status).toBe(400);
    const queue = await hrQueue(
      new Request(`${ORIGIN}/api/review/queue`, {
        headers: { cookie: `session=${tokenFor(cand)}` },
      }),
    );
    expect(queue.status).toBe(403);
    const [row] = await db.select().from(offers).where(eq(offers.id, id));
    expect(row.verificationStatus).toBe("PENDING_VERIFICATION");
  });
});

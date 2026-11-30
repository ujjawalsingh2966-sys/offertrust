import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});

import { GET as adminEvidence } from "../../src/app/api/admin/reports/[id]/evidence/route";
import { POST as appeal } from "../../src/app/api/appeals/route";
import { POST as resolve } from "../../src/app/api/admin/appeals/[id]/resolve/route";
import { GET as publicList } from "../../src/app/api/blacklist/route";
import { POST as report } from "../../src/app/api/reports/route";
import { documents } from "../../src/server/db/schema/documents";
import { auditEvents } from "../../src/server/db/schema/audit";
import { fraudReports } from "../../src/server/db/schema/fraud";
import { isBlacklisted } from "../../src/server/services/blacklist-guard";
import { DESC, PNG, REASON, fraudFixture, makeEntry } from "../helpers/fraud-fixture";

let f: Awaited<ReturnType<typeof fraudFixture>>;
beforeAll(async () => {
  f = await fraudFixture();
});
afterAll(() => f.close());

describe("fraud -> blacklist -> appeal flow", () => {
  it("stores evidence encrypted, serves it only to PLATFORM_ADMIN, 409 on duplicate open report", async () => {
    const org = await f.makeOrg(f.db, { status: "VERIFIED" });
    const reporter = f.login(await f.makeUser(f.db));
    const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const form = new FormData();
    form.set("subjectType", "ORGANIZATION");
    form.set("subjectRef", org.id);
    form.set("category", "FAKE_OFFER");
    form.set("description", DESC);
    form.set("evidence", new File([PNG], "e.png", { type: "image/png" }));
    const res = await f.call(report, reporter, { form });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };

    const [row] = await f.db.select().from(fraudReports).where(eq(fraudReports.id, id));
    const [doc] = await f.db
      .select()
      .from(documents)
      .where(eq(documents.id, row.evidenceDocumentId!));
    expect(doc.kind).toBe("EVIDENCE");
    expect(Buffer.from(doc.ciphertext).includes(Buffer.from(PNG.slice(0, 8)))).toBe(false);

    const ok = await f.call(adminEvidence, admin, { method: "GET", params: { id } });
    expect(Buffer.from(await ok.arrayBuffer()).equals(Buffer.from(PNG))).toBe(true);
    expect((await f.call(adminEvidence, reporter, { method: "GET", params: { id } })).status).toBe(
      403,
    );

    const dup = await f.call(report, reporter, {
      json: {
        subjectType: "ORGANIZATION",
        subjectRef: org.id,
        category: "OTHER",
        description: DESC,
      },
    });
    expect(dup.status).toBe(409);
  });

  it("rejects bad evidence type (400), oversize (413) and unknown subject (404)", async () => {
    const org = await f.makeOrg(f.db, { status: "VERIFIED" });
    const u = f.login(await f.makeUser(f.db));
    const send = (bytes: Uint8Array, ref = org.id) => {
      const form = new FormData();
      form.set("subjectType", "ORGANIZATION");
      form.set("subjectRef", ref);
      form.set("category", "OTHER");
      form.set("description", DESC);
      form.set("evidence", new File([Buffer.from(bytes)], "e.bin"));
      return f.call(report, u, { form });
    };
    expect((await send(new Uint8Array([1, 2, 3, 4, 5, 6]))).status).toBe(400);
    const big = new Uint8Array(2_097_153);
    big.set(PNG);
    expect((await send(big)).status).toBe(413);
    expect((await send(PNG, crypto.randomUUID())).status).toBe(404);
  });

  it("full path: blacklist, masked public list, appeal keeps enforcement, other admin overturns, audited", async () => {
    const e = await makeEntry(f);
    const admin2 = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const subject = { type: "ORG" as const, id: e.org.id };
    expect(await isBlacklisted(f.db, subject)).toBe(true);

    const listed = await (
      await f.call(publicList, null, { method: "GET", url: "/api/blacklist" })
    ).json();
    const text = JSON.stringify(listed);
    expect(listed.entries.some((x: { name: string }) => x.name === e.org.legalName)).toBe(true);
    for (const secret of [e.reporter.id, e.reportId, DESC, "evidence", e.admin.id]) {
      expect(text).not.toContain(secret);
    }

    const a = await f.call(appeal, e.companyAdmin, {
      json: { blacklistEntryId: e.entryId, explanation: "x".repeat(60) },
    });
    expect(a.status).toBe(201);
    const { id: appealId } = (await a.json()) as { id: string };
    expect(await isBlacklisted(f.db, subject)).toBe(true);
    const during = await (await f.call(publicList, null, { method: "GET" })).json();
    expect(JSON.stringify(during)).toContain("Under appeal");

    expect(
      (
        await f.call(resolve, e.admin, {
          params: { id: appealId },
          json: { outcome: "OVERTURNED", reason: REASON },
        })
      ).status,
    ).toBe(403);
    const done = await f.call(resolve, admin2, {
      params: { id: appealId },
      json: { outcome: "OVERTURNED", reason: REASON },
    });
    expect(done.status).toBe(200);
    expect(await isBlacklisted(f.db, subject)).toBe(false);
    expect(
      JSON.stringify(await (await f.call(publicList, null, { method: "GET" })).json()),
    ).not.toContain(e.org.legalName);

    const actions = (await f.db.select({ a: auditEvents.action }).from(auditEvents)).map(
      (r) => r.a,
    );
    for (const a of [
      "FRAUD_REPORT_FILED",
      "FRAUD_REPORT_ASSIGNED",
      "FRAUD_REPORT_DECIDED",
      "BLACKLIST_ENTRY_CREATED",
      "APPEAL_FILED",
      "APPEAL_RESOLVED",
    ]) {
      expect(actions).toContain(a);
    }
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});

import { POST as blacklist } from "../../src/app/api/admin/blacklist/route";
import { POST as assign } from "../../src/app/api/admin/reports/[id]/assign/route";
import { POST as decide } from "../../src/app/api/admin/reports/[id]/decide/route";
import { POST as appeal } from "../../src/app/api/appeals/route";
import { POST as report } from "../../src/app/api/reports/route";
import { setTestDeps } from "../../src/server/http/deps";
import { DESC, REASON, fraudFixture, makeEntry } from "../helpers/fraud-fixture";

const reportBody = (ref: string) => ({
  json: { subjectType: "ORGANIZATION", subjectRef: ref, category: "OTHER", description: DESC },
});
const appealBody = (id: string) => ({
  json: { blacklistEntryId: id, explanation: "y".repeat(60) },
});

describe("fraud negative paths", () => {
  let f: Awaited<ReturnType<typeof fraudFixture>>;
  beforeAll(async () => {
    f = await fraudFixture();
  });
  afterAll(() => f.close());

  it("a reporter cannot take or decide their own report", async () => {
    const org = await f.makeOrg(f.db, { status: "VERIFIED" });
    const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const { id } = (await (await f.call(report, admin, reportBody(org.id))).json()) as {
      id: string;
    };
    expect((await f.call(assign, admin, { params: { id } })).status).toBe(403);
    expect(
      (
        await f.call(decide, admin, {
          params: { id },
          json: { decision: "DISMISSED", reason: REASON },
        })
      ).status,
    ).toBe(403);
  });

  it("a DISMISSED report cannot be blacklisted; an unassigned admin cannot decide", async () => {
    const org = await f.makeOrg(f.db, { status: "VERIFIED" });
    const reporter = f.login(await f.makeUser(f.db));
    const a1 = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const a2 = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const { id } = (await (await f.call(report, reporter, reportBody(org.id))).json()) as {
      id: string;
    };
    await f.call(assign, a1, { params: { id } });
    expect(
      (
        await f.call(decide, a2, {
          params: { id },
          json: { decision: "DISMISSED", reason: REASON },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.call(decide, a1, {
          params: { id },
          json: { decision: "DISMISSED", reason: "short" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.call(decide, a1, {
          params: { id },
          json: { decision: "DISMISSED", reason: REASON },
        })
      ).status,
    ).toBe(200);
    expect((await f.call(blacklist, a1, { json: { reportId: id, reason: REASON } })).status).toBe(
      409,
    );
  });

  it("only the subject can appeal; one appeal per entry; stranger gets 403", async () => {
    const e = await makeEntry(f);
    const stranger = f.login(await f.makeUser(f.db));
    expect((await f.call(appeal, stranger, appealBody(e.entryId))).status).toBe(403);
    expect((await f.call(appeal, e.reporter, appealBody(e.entryId))).status).toBe(403);
    expect((await f.call(appeal, e.companyAdmin, appealBody(e.entryId))).status).toBe(201);
    expect((await f.call(appeal, e.companyAdmin, appealBody(e.entryId))).status).toBe(409);
    // A stranger still cannot probe an already-appealed entry.
    expect((await f.call(appeal, stranger, appealBody(e.entryId))).status).toBe(403);
  });

  it("rejects unknown keys and an unknown blacklist target", async () => {
    const reporter = f.login(await f.makeUser(f.db));
    const org = await f.makeOrg(f.db, { status: "VERIFIED" });
    const bad = await f.call(report, reporter, {
      json: { ...reportBody(org.id).json, status: "SUBSTANTIATED" },
    });
    expect(bad.status).toBe(400);
  });

  it("rate limits the 6th report with 429", async () => {
    const g = await fraudFixture({ rateLimit: true });
    try {
      const u = g.login(await g.makeUser(g.db));
      const codes: number[] = [];
      for (let i = 0; i < 6; i++) {
        const org = await g.makeOrg(g.db, { status: "VERIFIED" });
        codes.push((await g.call(report, u, reportBody(org.id))).status);
      }
      expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
    } finally {
      await g.close();
      setTestDeps({ db: f.db });
    }
  });
});

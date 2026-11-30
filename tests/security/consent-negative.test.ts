import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});

import { POST as decide } from "../../src/app/api/consent/requests/[id]/decide/route";
import { POST as request } from "../../src/app/api/consent/requests/route";
import { POST as revoke } from "../../src/app/api/consent/grants/[id]/revoke/route";
import { GET as shared } from "../../src/app/api/consent/shared/route";
import { schema } from "../../src/server/db/client";
import { consentFixture, PURPOSE } from "../helpers/consent-fixture";
import { fraudFixture } from "../helpers/fraud-fixture";
import { cases } from "./matrix/consent";

const { orgMemberships, blacklistEntries, fraudReports } = schema;
const get = { method: "GET", url: "/api/consent/shared" };

describe("consent negative paths", () => {
  let f: Awaited<ReturnType<typeof fraudFixture>>;
  beforeAll(async () => {
    f = await fraudFixture();
  });
  afterAll(() => f.close());

  const ask = (hr: { id: string }, email: string, over: object = {}) =>
    f.call(request, hr, {
      json: { candidateEmail: email, fields: ["ctc"], purpose: PURPOSE, expiresInDays: 5, ...over },
    });
  const grant = async (x: Awaited<ReturnType<typeof consentFixture>>) => {
    const { id } = (await (await ask(x.hr, x.candidate.email)).json()) as { id: string };
    const r = await f.call(decide, x.candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [x.others[0].id] },
    });
    return { id, ...((await r.json()) as { grantId: string }) };
  };

  it("matrix: wrong roles get 403 and anonymous gets 401", async () => {
    const x = await consentFixture(f);
    const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    expect(cases).toHaveLength(7);
    for (const c of cases) {
      const route = await import(
        /* @vite-ignore */ `../../src/app/api/${c.path.replace("/api/", "").replace(":id", "[id]")}/route`
      );
      const h = route[c.method];
      const id = "00000000-0000-4000-8000-000000000000";
      const o = {
        method: c.method,
        url: c.path,
        params: { id },
        json: c.method === "POST" ? {} : undefined,
      };
      expect((await f.call(h, null, o)).status).toBe(401);
      expect((await f.call(h, admin, o)).status).toBe(403);
      const wrong = [x.hr, x.candidate].find((u) => !(c.roles as string[]).includes(u.role));
      if (wrong) expect((await f.call(h, wrong, o)).status).toBe(403);
    }
  });

  it("duplicate pending request is 409; unknown fields and long expiry are 400; unrelated candidate is 404", async () => {
    const x = await consentFixture(f);
    expect((await ask(x.hr, x.candidate.email)).status).toBe(201);
    expect((await ask(x.hr, x.candidate.email)).status).toBe(409);
    expect((await ask(x.hr, x.candidate.email, { expiresInDays: 15 })).status).toBe(400);
    expect((await ask(x.hr, x.candidate.email, { fields: ["email"] })).status).toBe(400);
    expect((await ask(x.hr, x.candidate.email, { extra: 1 })).status).toBe(400);
    const stranger = await f.makeUser(f.db);
    expect((await ask(x.hr, stranger.email)).status).toBe(404);
  });

  it("a blacklisted HR cannot request", async () => {
    const x = await consentFixture(f);
    const admin = await f.makeUser(f.db, { role: "PLATFORM_ADMIN" });
    const [r] = await f.db
      .insert(fraudReports)
      .values({
        reporterId: admin.id,
        subjectType: "HR_USER",
        subjectRef: x.hr.id,
        category: "OTHER",
        description: "d".repeat(40),
      })
      .returning();
    await f.db.insert(blacklistEntries).values({
      fraudReportId: r.id,
      subjectType: "HR_USER",
      subjectId: x.hr.id,
      reason: "x".repeat(40),
      createdBy: admin.id,
    });
    expect((await ask(x.hr, x.candidate.email)).status).toBe(403);
  });

  it("only the addressed candidate can decide (404) or revoke (404); non-VERIFIED offers cannot be shared", async () => {
    const x = await consentFixture(f);
    const other = f.login(await f.makeUser(f.db));
    const { id } = (await (await ask(x.hr, x.candidate.email)).json()) as { id: string };
    expect(
      (await f.call(decide, other, { params: { id }, json: { decision: "DENY" } })).status,
    ).toBe(404);
    const pending = await x.offer({ verificationStatus: "PENDING_VERIFICATION" });
    const bad = await f.call(decide, x.candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [pending.id] },
    });
    expect(bad.status).toBe(400);
    const notRequested = await f.call(decide, x.candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [x.others[0].id], fields: ["fixed"] },
    });
    expect(notRequested.status).toBe(400);
    const ok = await f.call(decide, x.candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [x.others[0].id] },
    });
    const g = (await ok.json()) as { grantId: string };
    expect((await f.call(revoke, other, { params: { id: g.grantId } })).status).toBe(404);
  });

  it("another org's HR and another HR in the same org cannot read the grant", async () => {
    const x = await consentFixture(f);
    await grant(x);
    expect((await f.call(shared, x.hr, get)).status).toBe(200);

    const sameOrgHr = f.login(await f.makeUser(f.db, { role: "HR" }));
    await f.db
      .insert(orgMemberships)
      .values({ orgId: x.org.id, userId: sameOrgHr.id, status: "APPROVED" });
    expect((await f.call(shared, sameOrgHr, get)).status).toBe(403);

    const otherOrg = await f.makeOrg(f.db, { status: "VERIFIED" });
    const otherHr = f.login(await f.makeUser(f.db, { role: "HR" }));
    await f.db
      .insert(orgMemberships)
      .values({ orgId: otherOrg.id, userId: otherHr.id, status: "APPROVED" });
    expect((await f.call(shared, otherHr, get)).status).toBe(403);
  });

  it("revocation: every read after the committed revoke is 403, and double revoke is 409", async () => {
    const x = await consentFixture(f);
    const { grantId } = await grant(x);
    expect((await f.call(shared, x.hr, get)).status).toBe(200);
    expect((await f.call(revoke, x.candidate, { params: { id: grantId } })).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await f.call(shared, x.hr, get)).status).toBe(403);
    expect((await f.call(revoke, x.candidate, { params: { id: grantId } })).status).toBe(409);
  });
});

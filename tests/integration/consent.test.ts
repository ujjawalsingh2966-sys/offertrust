import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});

import { POST as decide } from "../../src/app/api/consent/requests/[id]/decide/route";
import { GET as listRequests, POST as request } from "../../src/app/api/consent/requests/route";
import { POST as revoke } from "../../src/app/api/consent/grants/[id]/revoke/route";
import { GET as shared } from "../../src/app/api/consent/shared/route";
import { GET as accessLog } from "../../src/app/api/consent/access-log/route";
import { POST as otherCheck } from "../../src/app/api/hr/other-offer-check/route";
import { eq } from "drizzle-orm";
import { schema } from "../../src/server/db/client";
import { readSharedOffers } from "../../src/server/services/consent";
import type { SessionUser } from "../../src/server/services/session";
import { consentFixture, PURPOSE } from "../helpers/consent-fixture";
import { fraudFixture } from "../helpers/fraud-fixture";

const get = (url: string, params?: Record<string, string>) => ({ method: "GET", url, params });

describe("consent flow", () => {
  let f: Awaited<ReturnType<typeof fraudFixture>>;
  beforeAll(async () => {
    f = await fraudFixture();
  });
  afterAll(() => f.close());

  it("request -> partial approve -> HR reads granted fields only -> revoke -> next read 403 and logged", async () => {
    const { hr, candidate, others } = await consentFixture(f);
    const created = await f.call(request, hr, {
      json: {
        candidateEmail: candidate.email,
        fields: ["company", "ctc", "fixed", "variable"],
        purpose: PURPOSE,
        expiresInDays: 7,
      },
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };

    // Candidate sees the incoming request.
    const incoming = (await (
      await f.call(listRequests, candidate, get("/api/consent/requests"))
    ).json()) as {
      requests: Array<{ id: string; status: string }>;
    };
    expect(incoming.requests.map((r) => [r.id, r.status])).toEqual([[id, "PENDING"]]);

    const approved = await f.call(decide, candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [others[0].id], fields: ["company", "ctc"] },
    });
    expect(approved.status).toBe(200);
    const { grantId } = (await approved.json()) as { grantId: string };

    const read = await f.call(shared, hr, get("/api/consent/shared"));
    expect(read.status).toBe(200);
    const text = await read.text();
    const body = JSON.parse(text) as {
      shared: Array<{ offers: Array<{ offerRef: string; fields: Record<string, unknown> }> }>;
    };
    expect(body.shared).toHaveLength(1);
    expect(body.shared[0].offers).toHaveLength(1);
    expect(Object.keys(body.shared[0].offers[0].fields).sort()).toEqual(["company", "ctc"]);
    expect(body.shared[0].offers[0].fields.ctc).toBe(7_770_000);
    // Ungranted fields and their values never leave.
    expect(text).not.toMatch(/fixed|variable|5550000|2220000|lifecycle|verification/i);
    expect(text).not.toContain(others[0].id);

    expect((await f.call(revoke, candidate, { params: { id: grantId } })).status).toBe(200);
    const after = await f.call(shared, hr, get("/api/consent/shared"));
    expect(after.status).toBe(403);

    const log = (await (
      await f.call(accessLog, candidate, get("/api/consent/access-log"))
    ).json()) as {
      entries: Array<{ outcome: string; returnedFields: string[] }>;
    };
    expect(log.entries.map((e) => e.outcome)).toEqual(["DENIED", "GRANTED"]);
    expect(log.entries[1].returnedFields.sort()).toEqual(["company", "ctc"]);
  });

  it("an expired grant is denied (injected clock)", async () => {
    const { hr, candidate, others } = await consentFixture(f);
    const { id } = (await (
      await f.call(request, hr, {
        json: {
          candidateEmail: candidate.email,
          fields: ["ctc"],
          purpose: PURPOSE,
          expiresInDays: 1,
        },
      })
    ).json()) as { id: string };
    await f.call(decide, candidate, {
      params: { id },
      json: { decision: "APPROVE", offerIds: [others[0].id] },
    });
    const actor = hr as unknown as SessionUser;
    await expect(readSharedOffers(f.db, actor, new Date())).resolves.toBeTruthy();
    await expect(
      readSharedOffers(f.db, actor, new Date(Date.now() + 2 * 86_400_000)),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("other-offer check returns a count only, and hides non-related or non-discoverable candidates", async () => {
    const { hr, candidate } = await consentFixture(f, { others: 2 });
    const ok = await f.call(otherCheck, hr, { json: { candidateEmail: candidate.email } });
    expect(await ok.json()).toEqual({ candidateKnown: true, verifiedOtherOffers: 2 });

    const stranger = await f.makeUser(f.db);
    const unknown = { candidateKnown: false, verifiedOtherOffers: null };
    expect(
      await (await f.call(otherCheck, hr, { json: { candidateEmail: stranger.email } })).json(),
    ).toEqual(unknown);

    await f.db
      .update(schema.users)
      .set({ privacyDiscoverable: false })
      .where(eq(schema.users.id, candidate.id));
    expect(
      await (await f.call(otherCheck, hr, { json: { candidateEmail: candidate.email } })).json(),
    ).toEqual(unknown);
  });

  it("denying a request notifies HR and blocks a second decision", async () => {
    const { hr, candidate } = await consentFixture(f);
    const { id } = (await (
      await f.call(request, hr, {
        json: {
          candidateEmail: candidate.email,
          fields: ["role"],
          purpose: PURPOSE,
          expiresInDays: 3,
        },
      })
    ).json()) as { id: string };
    expect(
      (await f.call(decide, candidate, { params: { id }, json: { decision: "DENY" } })).status,
    ).toBe(200);
    expect(
      (await f.call(decide, candidate, { params: { id }, json: { decision: "DENY" } })).status,
    ).toBe(409);
    const mine = (await (await f.call(listRequests, hr, get("/api/consent/requests"))).json()) as {
      requests: Array<{ status: string }>;
    };
    expect(mine.requests[0].status).toBe("DENIED");
    expect((await f.call(shared, hr, get("/api/consent/shared"))).status).toBe(403);
  });
});

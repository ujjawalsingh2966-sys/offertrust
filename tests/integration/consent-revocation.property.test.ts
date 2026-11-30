import fc from "fast-check";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});
import { POST as request } from "../../src/app/api/consent/requests/route";
import { POST as decide } from "../../src/app/api/consent/requests/[id]/decide/route";
import { POST as revoke } from "../../src/app/api/consent/grants/[id]/revoke/route";
import { GET as shared } from "../../src/app/api/consent/shared/route";
import { resetTestDeps } from "../../src/server/http/deps";
import { SHAREABLE_FIELDS } from "../../src/server/domain/consent";
import { consentFixture, PURPOSE } from "../helpers/consent-fixture";
import { fraudFixture } from "../helpers/fraud-fixture";
let f: Awaited<ReturnType<typeof fraudFixture>>;
let people: Awaited<ReturnType<typeof consentFixture>>;
beforeAll(async () => {
  f = await fraudFixture();
  people = await consentFixture(f);
});
afterAll(async () => {
  resetTestDeps();
  await f.close();
});
it("property: every read after committed revocation is forbidden for generated field subsets and read counts", async () => {
  const { hr, candidate, others } = people;
  await fc.assert(
    fc.asyncProperty(
      fc.subarray([...SHAREABLE_FIELDS], { minLength: 1 }),
      fc.integer({ min: 1, max: 3 }),
      async (fields, reads) => {
        const created = await f.call(request, hr, {
          json: {
            candidateEmail: candidate.email,
            fields,
            purpose: PURPOSE,
            expiresInDays: 7,
          },
        });
        expect(created.status).toBe(201);
        const { id } = (await created.json()) as { id: string };
        const approved = await f.call(decide, candidate, {
          params: { id },
          json: {
            decision: "APPROVE",
            offerIds: [others[0].id],
            fields,
          },
        });
        expect(approved.status).toBe(200);
        const { grantId } = (await approved.json()) as { grantId: string };
        const before = await f.call(shared, hr, { method: "GET" });
        expect(before.status).toBe(200);
        const body = (await before.json()) as {
          shared: Array<{ offers: Array<{ fields: Record<string, unknown> }> }>;
        };
        expect(Object.keys(body.shared[0].offers[0].fields).sort()).toEqual([...fields].sort());
        expect((await f.call(revoke, candidate, { params: { id: grantId } })).status).toBe(200);
        for (let read = 0; read < reads; read++) {
          const denied = await f.call(shared, hr, { method: "GET" });
          expect(denied.status).toBe(403);
          expect(await denied.text()).not.toMatch(/7770000|5550000|2220000/);
        }
      },
    ),
    { numRuns: 100 },
  );
}, 120_000);

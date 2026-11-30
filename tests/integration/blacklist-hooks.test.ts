import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});
import { POST as otherCheck } from "../../src/app/api/hr/other-offer-check/route";
import { POST as consentRequest } from "../../src/app/api/consent/requests/route";
import { GET as consentShared } from "../../src/app/api/consent/shared/route";
import { POST as issue } from "../../src/app/api/offers/route";
import { GET as queue } from "../../src/app/api/review/queue/route";
import { POST as reject } from "../../src/app/api/review/[id]/reject/route";
import { POST as verify } from "../../src/app/api/review/[id]/verify/route";
import { POST as upload } from "../../src/app/api/uploads/route";
import { schema } from "../../src/server/db/client";
import { consentFixture, PURPOSE } from "../helpers/consent-fixture";
import { fraudFixture } from "../helpers/fraud-fixture";

let f: Awaited<ReturnType<typeof fraudFixture>>;
beforeAll(async () => {
  f = await fraudFixture();
});
afterAll(() => f.close());

type Status = "ACTIVE" | "UNDER_APPEAL" | "OVERTURNED";
const ID = "11111111-1111-4111-8111-111111111111";

async function blacklist(
  type: "ORGANIZATION" | "HR_USER" | "CANDIDATE_USER",
  subjectId: string,
  status: Status,
) {
  const admin = await f.makeUser(f.db, { role: "PLATFORM_ADMIN" });
  const [r] = await f.db
    .insert(schema.fraudReports)
    .values({
      reporterId: admin.id,
      subjectType: type,
      subjectRef: subjectId,
      category: "OTHER",
      description: "d".repeat(30),
      status: "SUBSTANTIATED",
    })
    .returning();
  await f.db.insert(schema.blacklistEntries).values({
    fraudReportId: r.id,
    subjectType: type,
    subjectId,
    reason: "r".repeat(20),
    createdBy: admin.id,
    status,
  });
}

/** Blacklist enforcement answers 403 with "blacklisted"; other 403s (no grant, no membership) are not enforcement. */
const isBlocked = async (res: Response) =>
  res.status === 403 && /blacklisted/.test((await res.json()).error?.message ?? "");

const scenarios = (["ACTIVE", "UNDER_APPEAL", "OVERTURNED"] as const).flatMap((status) =>
  (["HR_USER", "ORGANIZATION"] as const).map((subject) => [status, subject] as const),
);

describe("HR / organization blacklist hooks (Req 32.5-32.7)", () => {
  it.each(scenarios)(
    "%s entry on the %s",
    async (status, subject) => {
      const fx = await consentFixture(f, { others: 0 });
      await blacklist(subject, subject === "HR_USER" ? fx.hr.id : fx.org.id, status);
      const enforced = status !== "OVERTURNED";
      const run = {
        "issue offer": () =>
          f.call(issue, fx.hr, {
            json: {
              candidateEmail: "asha@example.test",
              candidateName: "Asha Rao",
              roleTitle: "Engineer",
              ctcTotal: 1_200_000,
              ctcFixed: 1_000_000,
              ctcVariable: 200_000,
              joiningDate: "2099-06-01",
              validUntil: "2099-05-01",
              workLocation: "Pune",
            },
          }),
        "consent request": () =>
          f.call(consentRequest, fx.hr, {
            json: {
              candidateEmail: fx.candidate.email,
              fields: ["ctc"],
              purpose: PURPOSE,
              expiresInDays: 7,
            },
          }),
        "other-offer check": () =>
          f.call(otherCheck, fx.hr, { json: { candidateEmail: fx.candidate.email } }),
        "consent-shared read": () => f.call(consentShared, fx.hr, { method: "GET" }),
        "review queue": () => f.call(queue, fx.hr, { method: "GET" }),
        "verify upload": () =>
          f.call(verify, fx.hr, {
            params: { id: ID },
            json: { ctcTotal: 100, ctcFixed: 80, ctcVariable: 20 },
          }),
        "reject upload": () =>
          f.call(reject, fx.hr, { params: { id: ID }, json: { reason: "Does not match records" } }),
      };
      for (const [name, act] of Object.entries(run)) {
        const res = await act();
        const blocked = await isBlocked(res.clone());
        expect(blocked, `${name} while ${status} on ${subject}`).toBe(enforced);
        if (!enforced) expect(res.status, `${name} after OVERTURNED`).toBeLessThan(500);
      }
    },
    60_000,
  );
});

describe("candidate blacklist hook (Req 32.8)", () => {
  it.each(["ACTIVE", "UNDER_APPEAL", "OVERTURNED"] as const)(
    "%s entry blocks uploads except OVERTURNED",
    async (status) => {
      const cand = f.login(await f.makeUser(f.db));
      await blacklist("CANDIDATE_USER", cand.id, status);
      const form = new FormData();
      form.set("file", new File([new TextEncoder().encode("%PDF-1.4 not a real letter")], "o.pdf"));
      const res = await f.call(upload, cand, { form });
      expect(await isBlocked(res)).toBe(status !== "OVERTURNED");
    },
  );
});

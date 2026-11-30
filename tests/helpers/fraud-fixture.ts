import { setTestDeps } from "../../src/server/http/deps";
import type { SessionUser } from "../../src/server/services/session";
import { createTestDb, makeOrg, makeUser } from "./test-db";

export const ORIGIN = "http://localhost:3000";
type Handler = (
  req: Request,
  ctx?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;

/** Fresh DB + token->user session map wired into the route layer. Callers must set env first (vi.hoisted). */
export async function fraudFixture(opts: { rateLimit?: boolean } = {}) {
  const { db, close, client } = await createTestDb();
  const sessions = new Map<string, SessionUser>();
  let hits = 0;
  setTestDeps({
    db,
    appOrigin: () => ORIGIN,
    getSessionUser: async (t) => sessions.get(t) ?? null,
    // Mirrors the fraudReport policy (5 per window) so the 6th call is denied.
    rateLimit: async () =>
      opts.rateLimit && ++hits > 5 ? { allow: false, retryAfterSeconds: 60 } : { allow: true },
  });
  const login = (u: Awaited<ReturnType<typeof makeUser>>) => {
    sessions.set(`t-${u.id}`, u as unknown as SessionUser);
    return u;
  };
  const call = (
    h: Handler,
    as: { id: string } | null,
    o: {
      method?: string;
      json?: unknown;
      form?: FormData;
      params?: Record<string, string>;
      url?: string;
    } = {},
  ) =>
    h(
      new Request(`${ORIGIN}${o.url ?? "/api/x"}`, {
        method: o.method ?? "POST",
        headers: {
          ...(o.method === "GET" ? {} : { origin: ORIGIN }),
          ...(as ? { cookie: `session=t-${as.id}` } : {}),
          ...(o.json !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: o.form ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined),
      }),
      { params: Promise.resolve(o.params ?? {}) },
    );
  return { db, client, close, login, call, makeUser, makeOrg };
}

/** Reported org -> assigned -> SUBSTANTIATED -> blacklisted by `admin`, all through the real routes. */
export async function makeEntry(f: Awaited<ReturnType<typeof fraudFixture>>) {
  const { POST: report } = await import("../../src/app/api/reports/route");
  const { POST: assign } = await import("../../src/app/api/admin/reports/[id]/assign/route");
  const { POST: decide } = await import("../../src/app/api/admin/reports/[id]/decide/route");
  const { POST: blacklist } = await import("../../src/app/api/admin/blacklist/route");
  const companyAdmin = f.login(await f.makeUser(f.db, { role: "COMPANY_ADMIN" }));
  const org = await f.makeOrg(f.db, { status: "VERIFIED", adminUserId: companyAdmin.id });
  const reporter = f.login(await f.makeUser(f.db));
  const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
  const r = await f.call(report, reporter, {
    json: {
      subjectType: "ORGANIZATION",
      subjectRef: org.id,
      category: "PAYMENT_REQUEST",
      description: DESC,
    },
  });
  const { id: reportId } = (await r.json()) as { id: string };
  const params = { id: reportId };
  await f.call(assign, admin, { params });
  await f.call(decide, admin, { params, json: { decision: "SUBSTANTIATED", reason: REASON } });
  const b = await f.call(blacklist, admin, { json: { reportId, reason: REASON } });
  const { id: entryId } = (await b.json()) as { id: string };
  return { companyAdmin, org, reporter, admin, reportId, entryId };
}

export const DESC = "This company asked me to pay a refundable training deposit before joining.";
export const REASON = "Evidence reviewed: payment request confirmed with bank statement.";
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});
import { GET as getDocument } from "../../src/app/api/documents/[id]/route";
import { GET as getOffer } from "../../src/app/api/offers/[id]/route";
import { POST as logout } from "../../src/app/api/auth/logout/route";
import { GET as me } from "../../src/app/api/auth/me/route";
import { POST as login } from "../../src/app/api/auth/login/route";
import { POST as suspend } from "../../src/app/api/admin/users/[id]/suspend/route";
import { schema } from "../../src/server/db/client";
import { setTestDeps } from "../../src/server/http/deps";
import { hashPassword } from "../../src/server/security/password";
import { storeDocument } from "../../src/server/services/document";
import { createSession, getSessionUser } from "../../src/server/services/session";
import { consentFixture } from "../helpers/consent-fixture";
import { fraudFixture, ORIGIN } from "../helpers/fraud-fixture";
import { cases as auth } from "./matrix/auth";
import { cases as consent } from "./matrix/consent";
import { cases as dash } from "./matrix/dash";
import { cases as fraud } from "./matrix/fraud";
import { cases as offers } from "./matrix/offers";
import { cases as orgs } from "./matrix/orgs";
import { cases as upload } from "./matrix/upload";

const ID = "11111111-1111-4111-8111-111111111111";
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const loaders = import.meta.glob<Record<string, (r: Request, c?: object) => Promise<Response>>>(
  "../../src/app/api/**/route.ts",
);
const toPath = (file: string) =>
  `/api/${file.replace(/\/?route\.ts$/, "")}`.replace(/\[(\w+)\]/g, ":$1");

let f: Awaited<ReturnType<typeof fraudFixture>>;
beforeAll(async () => {
  f = await fraudFixture();
});
afterAll(() => f.close());
beforeEach(() => setTestDeps({ getSessionUser: (t) => getSessionUser(f.db, t) })); // real sessions, not the fixture map

describe("sessions", () => {
  it("logout kills the token; a pre-set cookie is never adopted at login (no fixation)", async () => {
    const user = await f.makeUser(f.db, {
      passwordHash: await hashPassword("correct horse battery"),
    });
    const old = (await createSession(f.db, user.id)).token;
    const withCookie = (path: string, token: string, method = "POST") =>
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { origin: ORIGIN, cookie: `session=${token}` },
      });
    expect((await me(withCookie("/api/auth/me", old, "GET"))).status).toBe(200);
    expect((await logout(withCookie("/api/auth/logout", old))).status).toBe(200);
    expect((await me(withCookie("/api/auth/me", old, "GET"))).status).toBe(401);

    const attackerChosen = "attacker-chosen-token";
    const res = await login(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: `session=${attackerChosen}`,
        },
        body: JSON.stringify({ email: user.email, password: "correct horse battery" }),
      }),
    );
    expect(res.status).toBe(200);
    const issued = /session=([^;]+)/.exec(res.headers.get("set-cookie")!)![1];
    expect(issued).not.toBe(attackerChosen);
    expect((await me(withCookie("/api/auth/me", attackerChosen, "GET"))).status).toBe(401);
    expect((await me(withCookie("/api/auth/me", issued, "GET"))).status).toBe(200);
  });

  it("suspending a user kills their live session immediately", async () => {
    const admin = await f.makeUser(f.db, { role: "PLATFORM_ADMIN" });
    const victim = await f.makeUser(f.db);
    const adminToken = (await createSession(f.db, admin.id)).token;
    const token = (await createSession(f.db, victim.id)).token;
    const asVictim = () =>
      me(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `session=${token}` } }));
    expect((await asVictim()).status).toBe(200);
    const res = await suspend(
      new Request(`${ORIGIN}/api/admin/users/${victim.id}/suspend`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: `session=${adminToken}`,
        },
        body: JSON.stringify({ reason: "Confirmed policy violation by review" }),
      }),
      { params: Promise.resolve({ id: victim.id }) },
    );
    expect(res.status).toBe(200);
    expect((await asVictim()).status).toBe(401);
  });
});

describe("Origin check on every state-changing route (Req 42.1)", () => {
  const rows = [auth, consent, dash, fraud, offers, orgs, upload]
    .flat()
    .filter((r) => WRITES.has(r.method));
  it.each(rows.map((r) => [`${r.method} ${r.path}`, r] as const))(
    "%s rejects foreign and missing Origin with 403",
    async (_n, row) => {
      const key = Object.keys(loaders).find((k) => toPath(k.split("/api/")[1]) === row.path)!;
      const handler = (await loaders[key]())[row.method];
      for (const origin of ["https://evil.example", undefined]) {
        const res = await handler(
          new Request(`${ORIGIN}${row.path.replaceAll(":id", ID)}`, {
            method: row.method,
            headers: { "content-type": "application/json", ...(origin && { origin }) },
            body: "{}",
          }),
          { params: Promise.resolve({ id: ID }) },
        );
        expect(res.status).toBe(403);
        expect((await res.json()).error.message).toBe("Cross-origin request rejected");
      }
    },
    30_000,
  );
});

describe("IDOR: foreign resources look nonexistent (Req 43)", () => {
  it("offers and offer letters of another candidate / organization answer 404", async () => {
    const fx = await consentFixture(f);
    const offer = fx.others[0];
    const letter = await storeDocument(f.db, {
      bytes: new TextEncoder().encode("%PDF-1.4 fake"),
      mime: "application/pdf",
      kind: "OFFER_LETTER",
    });
    await f.db
      .update(schema.offers)
      .set({ documentId: letter.id })
      .where(eq(schema.offers.id, offer.id));
    const otherCandidate = f.login(await f.makeUser(f.db));
    const otherOrg = await f.makeOrg(f.db, { status: "VERIFIED" });
    const otherHr = f.login(await f.makeUser(f.db, { role: "HR" }));
    await f.db
      .insert(schema.orgMemberships)
      .values({ orgId: otherOrg.id, userId: otherHr.id, status: "APPROVED" });
    const get = async (h: typeof getOffer, as: { id: string }, id: string) =>
      h(
        new Request(`${ORIGIN}/api/x`, {
          headers: { cookie: `session=${(await createSession(f.db, as.id)).token}` },
        }),
        { params: Promise.resolve({ id }) },
      );

    for (const stranger of [otherCandidate, otherHr]) {
      expect((await get(getOffer, stranger, offer.id)).status).toBe(404);
      expect((await get(getDocument, stranger, letter.id)).status).toBe(404);
    }
    // Positive control: the owner gets both.
    expect((await get(getOffer, fx.candidate, offer.id)).status).toBe(200);
    expect((await get(getDocument, fx.candidate, letter.id)).status).toBe(200);
  });
});

describe("error responses leak nothing internal (Req 44)", () => {
  it("an internal failure returns a generic message with a correlation id only", async () => {
    const secret =
      'select * from "users" where password_hash = $1 at C:\\app\\src\\server\\db.ts:12';
    setTestDeps({
      getSessionUser: async () => {
        throw new Error(secret);
      },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await me(
        new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: "session=x" } }),
      );
      const text = await res.text();
      expect(res.status).toBe(500);
      const { error } = JSON.parse(text);
      expect(error.message).toBe("Internal server error");
      expect(error.correlationId).toBeTruthy();
      expect(text).not.toMatch(/select|password_hash|C:\\|\.ts|node_modules|\n\s+at /i);
      // The log carries the same correlation id but never the raw message.
      expect(log.mock.calls.join(" ")).toContain(error.correlationId);
      expect(log.mock.calls.join(" ")).not.toContain("password_hash");
    } finally {
      log.mockRestore();
    }
  });
});

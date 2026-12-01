import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// env.ts parses process.env at import time, so the keys must exist before any import runs.
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});

import { schema, type Db } from "../../src/server/db/client";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { GET as getDocument } from "../../src/app/api/documents/[id]/route";
import { GET as getOfferRoute } from "../../src/app/api/offers/[id]/route";
import { POST as postStatus } from "../../src/app/api/offers/[id]/status/route";
import { GET as listRoute, POST as issueRoute } from "../../src/app/api/offers/route";
import { GET as publicKeyRoute } from "../../src/app/api/public-key/route";
import { getPublicKeyPem, verifyVersioned } from "../../src/server/security/signing";
import { expireStaleOffers, issueOffer, istDate } from "../../src/server/services/offers";
import { publicVerify } from "../../src/server/services/verify";
import type { SessionUser } from "../../src/server/services/session";
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";

const ORIGIN = "http://localhost:3000";
const { documents, offers, offerStatusHistory, orgMemberships } = schema;
const KEY = process.env.SIGNING_PRIVATE_KEY!;

let db: Db;
let close: () => Promise<void>;
const users = new Map<string, SessionUser>();

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  setTestDeps({
    db,
    appOrigin: () => ORIGIN,
    getSessionUser: async (t) => users.get(t) ?? null,
    rateLimit: async () => ({ allow: true }),
  });
});
afterAll(async () => {
  resetTestDeps();
  await close();
});
afterEach(() => vi.restoreAllMocks());

async function actor(row: Awaited<ReturnType<typeof makeUser>>): Promise<SessionUser> {
  const u = {
    id: row.id,
    role: row.role,
    fullName: row.fullName,
    email: row.email,
    institutionId: row.institutionId,
    status: "ACTIVE",
  } as SessionUser;
  users.set(u.id, u);
  return u;
}

async function setup(orgStatus: "VERIFIED" | "PENDING" = "VERIFIED", membership = "APPROVED") {
  const hrRow = await makeUser(db, { role: "HR" });
  const adminRow = await makeUser(db, { role: "COMPANY_ADMIN" });
  const org = await makeOrg(db, { status: orgStatus, adminUserId: adminRow.id });
  await db
    .insert(orgMemberships)
    .values({ orgId: org.id, userId: hrRow.id, status: membership as "APPROVED" });
  return { org, hr: await actor(hrRow), admin: await actor(adminRow) };
}

const req = (method: string, path: string, who?: SessionUser, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      origin: ORIGIN,
      ...(who && { cookie: `session=${who.id}` }),
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let n = 0;
const terms = (email: string, extra: object = {}) => ({
  candidateEmail: email,
  candidateName: "Asha Rao",
  roleTitle: `Engineer ${++n}`,
  ctcTotal: 1_200_000,
  ctcFixed: 1_000_000,
  ctcVariable: 200_000,
  joiningDate: "2099-06-01",
  validUntil: "2099-05-01",
  workLocation: "Pune",
  ...extra,
});

async function issue(hr: SessionUser, email: string, extra: object = {}) {
  const res = await issueRoute(req("POST", "/api/offers", hr, terms(email, extra)));
  return { res, json: (await res.json()) as { id: string; publicCode: string } };
}

describe("issuance", () => {
  it.each([
    ["before IST midnight", "2035-06-10T18:29:59.999Z", "2035-06-10"],
    ["at IST midnight", "2035-06-10T18:30:00.000Z", "2035-06-11"],
  ])("publicly verifies the issued signature %s", async (_label, instant, expectedDate) => {
    const { hr } = await setup();
    const now = new Date(instant);
    const issued = await issueOffer(db, hr, terms("signature@example.test"), now);
    const [saved] = await db.select().from(offers).where(eq(offers.id, issued.id));
    expect(saved.createdAt.getTime()).toBe(now.getTime());
    expect(istDate(saved.createdAt)).toBe(expectedDate);
    expect(
      await publicVerify(db, { sha256: saved.letterHash!, code: issued.publicCode }, KEY),
    ).toMatchObject({ status: "VERIFIED", signatureValid: true, issuedOn: expectedDate });
  });

  it("issues an encrypted, signed offer with history and notification", async () => {
    const { org, hr } = await setup();
    const cand = await actor(await makeUser(db, { email: "Asha@Example.test" }));
    const { res, json } = await issue(hr, "asha@example.test");
    expect(res.status).toBe(201);

    const [offer] = await db.select().from(offers).where(eq(offers.id, json.id));
    expect(offer).toMatchObject({
      orgId: org.id,
      candidateId: cand.id,
      verificationStatus: "VERIFIED",
      lifecycleStatus: "OFFERED",
      source: "ISSUED",
    });
    const [doc] = await db.select().from(documents).where(eq(documents.id, offer.documentId!));
    const download = await getDocument(req("GET", "/x", hr), ctx(offer.documentId!));
    const pdf = Buffer.from(await download.arrayBuffer());
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(Buffer.from(doc.ciphertext).equals(pdf)).toBe(false);
    expect(Buffer.from(doc.ciphertext).includes(Buffer.from("%PDF"))).toBe(false);
    expect(createHash("sha256").update(pdf).digest("hex")).toBe(offer.letterHash);
    expect(doc.sha256).toBe(offer.letterHash);

    const pem = await (await publicKeyRoute(req("GET", "/api/public-key"))).text();
    expect(pem).toBe(getPublicKeyPem(KEY));
    expect(
      verifyVersioned(
        {
          offerCode: offer.publicCode,
          letterHash: offer.letterHash!,
          organizationId: org.id,
          issueDate: istDate(offer.createdAt),
        },
        offer.signature!,
        pem,
        offer.signingKeyId!,
      ),
    ).toBe(true);

    const history = await db
      .select()
      .from(offerStatusHistory)
      .where(eq(offerStatusHistory.offerId, json.id));
    expect(history.map((h) => h.newStatus)).toEqual(["OFFERED"]);
    const notes = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, cand.id));
    expect(notes).toHaveLength(1);
  });

  it("rejects duplicate terms with 409 and the existing code", async () => {
    const { hr } = await setup();
    const body = terms("dup@example.test");
    const first = await issueRoute(req("POST", "/api/offers", hr, body));
    const second = await issueRoute(req("POST", "/api/offers", hr, body));
    const { publicCode } = (await first.json()) as { publicCode: string };
    expect(second.status).toBe(409);
    const err = (await second.json()) as { error: { details: { existingOfferCode: string } } };
    expect(err.error.details.existingOfferCode).toBe(publicCode);
  });

  it.each([
    ["unverified org", "PENDING", "APPROVED"],
    ["pending HR", "VERIFIED", "PENDING"],
  ] as const)("%s cannot issue (403)", async (_n, orgStatus, membership) => {
    const { hr } = await setup(orgStatus, membership);
    expect((await issue(hr, "x@example.test")).res.status).toBe(403);
  });

  it("rejects orgId, bad compensation and past dates", async () => {
    const { org, hr } = await setup();
    const post = (b: object) => issueRoute(req("POST", "/api/offers", hr, b));
    expect((await post(terms("a@example.test", { orgId: org.id }))).status).toBe(400);
    expect((await post(terms("a@example.test", { ctcVariable: 200_001 }))).status).toBe(400);
    const past = await post(terms("a@example.test", { joiningDate: "2000-01-01" }));
    expect(past.status).toBe(400);
  });

  it("only HR may issue", async () => {
    const { admin } = await setup();
    expect(
      (await issueRoute(req("POST", "/api/offers", admin, terms("a@example.test")))).status,
    ).toBe(403);
  });
});

describe("reads and document access", () => {
  it("scopes reads by tenant, candidate and role", async () => {
    const a = await setup();
    const b = await setup();
    const mine = await actor(await makeUser(db, { email: "mine@example.test" }));
    const other = await actor(await makeUser(db, { email: "other@example.test" }));
    const platform = await actor(await makeUser(db, { role: "PLATFORM_ADMIN" }));
    const { json } = await issue(a.hr, "mine@example.test");
    const [offer] = await db.select().from(offers).where(eq(offers.id, json.id));

    const get = (who: SessionUser) => getOfferRoute(req("GET", "/x", who), ctx(json.id));
    expect((await get(mine)).status).toBe(200);
    expect((await get(a.hr)).status).toBe(200);
    expect((await get(a.admin)).status).toBe(200);
    expect((await get(platform)).status).toBe(200);
    for (const denied of [other, b.hr, b.admin]) expect((await get(denied)).status).toBe(404);

    const doc = (who: SessionUser) => getDocument(req("GET", "/x", who), ctx(offer.documentId!));
    for (const ok of [mine, a.hr, a.admin]) expect((await doc(ok)).status).toBe(200);
    for (const denied of [other, b.hr, b.admin, platform]) {
      expect((await doc(denied)).status).toBe(404);
    }
    expect((await getDocument(req("GET", "/x", mine), ctx("not-a-uuid"))).status).toBe(404);

    const list = async (who: SessionUser) =>
      (
        (await (await listRoute(req("GET", "/api/offers?limit=50", who))).json()) as {
          offers: { id: string; company: string }[];
        }
      ).offers;
    expect((await list(mine)).map((o) => o.id)).toEqual([json.id]);
    expect(await list(other)).toEqual([]);
    expect((await list(a.hr)).map((o) => o.id)).toContain(json.id);
    expect((await list(b.hr)).map((o) => o.id)).not.toContain(json.id);
    expect((await list(platform)).map((o) => o.id)).toContain(json.id);
  });

  it("documents: headers, EVIDENCE only for platform admin, admin queue access", async () => {
    const { hr } = await setup();
    const platform = await actor(await makeUser(db, { role: "PLATFORM_ADMIN" }));
    const { json } = await issue(hr, "hdr@example.test");
    const [offer] = await db.select().from(offers).where(eq(offers.id, json.id));
    const res = await getDocument(req("GET", "/x", hr), ctx(offer.documentId!));
    expect(res.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-store");

    const { storeDocument } = await import("../../src/server/services/document");
    const ev = await storeDocument(db, {
      bytes: new Uint8Array([1, 2, 3]),
      mime: "image/png",
      kind: "EVIDENCE",
    });
    expect((await getDocument(req("GET", "/x", hr), ctx(ev.id))).status).toBe(404);
    expect((await getDocument(req("GET", "/x", platform), ctx(ev.id))).status).toBe(200);

    await db
      .update(offers)
      .set({ verificationStatus: "PENDING_VERIFICATION" })
      .where(eq(offers.id, json.id));
    expect((await getDocument(req("GET", "/x", platform), ctx(offer.documentId!))).status).toBe(
      200,
    );

    // A tampered auth tag must yield 404, never partial bytes.
    await db
      .update(documents)
      .set({ tag: new Uint8Array(16) })
      .where(eq(documents.id, offer.documentId!));
    expect((await getDocument(req("GET", "/x", hr), ctx(offer.documentId!))).status).toBe(404);
  });
});

describe("lifecycle", () => {
  it("candidate accepts, HR marks joined; illegal moves are 409", async () => {
    const { hr } = await setup();
    const cand = await actor(await makeUser(db, { email: "life@example.test" }));
    const { json } = await issue(hr, "life@example.test");
    const move = (who: SessionUser, status: string) =>
      postStatus(req("POST", `/api/offers/${json.id}/status`, who, { status }), ctx(json.id));

    expect((await move(hr, "JOINED")).status).toBe(409);
    expect((await move(cand, "JOINED")).status).toBe(409);
    expect((await move(cand, "ACCEPTED")).status).toBe(200);
    expect((await move(cand, "ACCEPTED")).status).toBe(409);
    expect((await move(hr, "JOINED")).status).toBe(200);
    expect((await move(hr, "WITHDRAWN")).status).toBe(409);

    const history = await db
      .select()
      .from(offerStatusHistory)
      .where(eq(offerStatusHistory.offerId, json.id));
    expect(history.map((h) => h.newStatus).sort()).toEqual(["ACCEPTED", "JOINED", "OFFERED"]);
    const notes = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, hr.id));
    expect(notes.length).toBeGreaterThan(0);
  });

  it("strangers get 404 on transitions", async () => {
    const a = await setup();
    const b = await setup();
    const stranger = await actor(await makeUser(db, { email: "str@example.test" }));
    const { json } = await issue(a.hr, "someone@example.test");
    for (const who of [stranger, b.hr]) {
      const res = await postStatus(req("POST", "/x", who, { status: "ACCEPTED" }), ctx(json.id));
      expect(res.status).toBe(404);
    }
  });

  it("expires stale offers with an injected clock and then blocks transitions", async () => {
    const { hr } = await setup();
    const cand = await actor(await makeUser(db, { email: "exp@example.test" }));
    const issuedAt = new Date("2099-01-01T06:00:00Z");
    const { id } = await issueOffer(
      db,
      hr,
      terms("exp@example.test", { validUntil: "2099-02-01", joiningDate: "2099-03-01" }),
      issuedAt,
    );
    expect(await expireStaleOffers(db, new Date("2099-02-01T10:00:00Z"))).toBe(0);
    expect(await expireStaleOffers(db, new Date("2099-02-02T10:00:00Z"))).toBeGreaterThanOrEqual(1);
    const [row] = await db.select().from(offers).where(eq(offers.id, id));
    expect(row.verificationStatus).toBe("EXPIRED");
    const hist = await db
      .select()
      .from(offerStatusHistory)
      .where(eq(offerStatusHistory.offerId, id));
    expect(hist.map((h) => h.newStatus)).toContain("EXPIRED");
    const res = await postStatus(req("POST", "/x", cand, { status: "ACCEPTED" }), ctx(id));
    expect(res.status).toBe(409);
  });
});

it("accepts benefits beyond fixed plus variable and rejects over-total or database-overflow amounts", async () => {
  const { hr } = await setup();
  expect((await issue(hr, "benefits@example.test", { ctcTotal: 1_300_000 })).res.status).toBe(201);
  expect((await issue(hr, "invalid-sum@example.test", { ctcTotal: 1_100_000 })).res.status).toBe(
    400,
  );
  expect((await issue(hr, "overflow@example.test", { ctcTotal: 2_147_483_648 })).res.status).toBe(
    400,
  );
});

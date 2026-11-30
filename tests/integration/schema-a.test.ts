import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { pushSchema } from "drizzle-kit/api";
import * as enums from "../../src/server/db/schema/enums";
import * as documents from "../../src/server/db/schema/documents";
import * as identity from "../../src/server/db/schema/identity";
import * as organizations from "../../src/server/db/schema/organizations";
import * as offers from "../../src/server/db/schema/offers";

const { users, institutions, sessions } = identity;
const { organizations: orgs } = organizations;
const db = drizzle({ client: new PGlite() });

// Drizzle wraps driver errors; the SQLSTATE lives on `cause`.
async function sqlState(p: Promise<unknown>) {
  const e = (await p.then(
    () => null,
    (x: unknown) => x,
  )) as { cause?: { code?: string } } | null;
  expect(e).not.toBeNull();
  return e!.cause!.code;
}

let instId: string;
let userId: string;
let orgId: string;
let n = 0;
const offer = (o: Partial<typeof offers.offers.$inferInsert> = {}) => ({
  publicCode: `OT-2025-${++n}`,
  verificationStatus: "VERIFIED" as const,
  source: "ISSUED" as const,
  ctcTotal: 1000,
  ctcFixed: 700,
  ctcVariable: 300,
  ...o,
});

beforeAll(async () => {
  const { apply } = await pushSchema(
    { ...enums, ...documents, ...identity, ...organizations, ...offers },
    db as never,
  );
  await apply();
  [{ id: instId }] = await db.insert(institutions).values({ name: "IIT" }).returning();
  [{ id: userId }] = await db
    .insert(users)
    .values({ role: "HR", fullName: "A", email: "A@x.com", passwordHash: "h" })
    .returning();
  [{ id: orgId }] = await db
    .insert(orgs)
    .values({ legalName: "Acme", emailDomain: "acme.com", dnsToken: "t" })
    .returning();
}, 60_000);

describe("schema part A", () => {
  it("accepts a valid offer and rejects bad compensation (23514)", async () => {
    await db.insert(offers.offers).values(offer());
    for (const bad of [
      { ctcFixed: 800, ctcVariable: 300 }, // fixed + variable > total
      { ctcFixed: 0, ctcVariable: 0 },
      { ctcTotal: 0 },
    ]) {
      expect(await sqlState(db.insert(offers.offers).values(offer(bad)))).toBe("23514");
    }
  });

  it("rejects a duplicate terms_fingerprint per org but allows it across orgs / null org", async () => {
    const [{ id: other }] = await db
      .insert(orgs)
      .values({ legalName: "B", emailDomain: "b.com", dnsToken: "t" })
      .returning();
    await db.insert(offers.offers).values(offer({ orgId, termsFingerprint: "fp" }));
    expect(
      await sqlState(db.insert(offers.offers).values(offer({ orgId, termsFingerprint: "fp" }))),
    ).toBe("23505");
    await db.insert(offers.offers).values(offer({ orgId: other, termsFingerprint: "fp" }));
    await db.insert(offers.offers).values(offer({ termsFingerprint: "fp" }));
    await db.insert(offers.offers).values(offer({ termsFingerprint: "fp" }));
  });

  it("rejects a duplicate public_code", async () => {
    await db.insert(offers.offers).values(offer({ publicCode: "DUP" }));
    expect(await sqlState(db.insert(offers.offers).values(offer({ publicCode: "DUP" })))).toBe(
      "23505",
    );
  });

  it("rejects a duplicate session token hash", async () => {
    const s = { userId, tokenHash: "abc", expiresAt: new Date(Date.now() + 1000) };
    await db.insert(sessions).values(s);
    expect(await sqlState(db.insert(sessions).values(s))).toBe("23505");
  });

  it("treats user email as case-insensitively unique", async () => {
    expect(
      await sqlState(
        db.insert(users).values({ role: "HR", fullName: "B", email: "a@X.COM", passwordHash: "h" }),
      ),
    ).toBe("23505");
  });

  it("requires an institution for CANDIDATE and PLACEMENT_COORDINATOR", async () => {
    const base = { fullName: "C", passwordHash: "h" };
    expect(
      await sqlState(db.insert(users).values({ ...base, role: "CANDIDATE", email: "c1@x.com" })),
    ).toBe("23514");
    expect(
      await sqlState(
        db.insert(users).values({ ...base, role: "PLACEMENT_COORDINATOR", email: "c2@x.com" }),
      ),
    ).toBe("23514");
    await db
      .insert(users)
      .values({ ...base, role: "CANDIDATE", email: "c3@x.com", institutionId: instId });
  });
});

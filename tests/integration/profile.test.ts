import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
});
import { PATCH } from "../../src/app/api/me/route";
import { schema } from "../../src/server/db/client";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { checkOtherOffers } from "../../src/server/services/consent";
import { getProfile } from "../../src/server/services/profile";
import type { SessionUser } from "../../src/server/services/session";
import { call } from "../helpers/http";
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let actor: SessionUser;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
afterEach(resetTestDeps);
beforeEach(async () => {
  actor = await makeUser(t.db);
  setTestDeps({
    db: t.db,
    appOrigin: () => "http://localhost:3000",
    getSessionUser: async (token) => (token === "valid" ? actor : null),
  });
});
const patch = (body: unknown, cookie = true, origin = "http://localhost:3000") =>
  call(PATCH, "PATCH", "/api/me", body, { origin, ...(cookie ? { cookie: "session=valid" } : {}) });

it("updates only the caller and audits field names without storing profile content", async () => {
  const other = await makeUser(t.db, { fullName: "Unchanged" });
  const response = await patch({
    fullName: "  Updated Person  ",
    academicProgram: "CS",
    graduationYear: 2028,
    privacyDiscoverable: false,
  });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.profile).toMatchObject({
    id: actor.id,
    fullName: "Updated Person",
    privacyDiscoverable: false,
    academicProgram: "CS",
    graduationYear: 2028,
  });
  expect(JSON.stringify(body)).not.toMatch(/passwordHash|tokenHash/);
  expect((await getProfile(t.db, { ...actor, id: other.id })).fullName).toBe("Unchanged");
  const events = await t.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.targetId, actor.id));
  expect(events).toHaveLength(1);
  expect(events[0]!.action).toBe("PROFILE_UPDATED");
  expect(JSON.stringify(events[0]!.metadata)).not.toContain("Updated Person");
});

it.each([
  {},
  { fullName: "  " },
  { privacyDiscoverable: "false" },
  { graduationYear: 2028.5 },
  { role: "PLATFORM_ADMIN" },
  { email: "other@example.test" },
  { institutionId: "other" },
  { id: "other" },
])("rejects invalid or protected profile data: %j", async (body) => {
  expect((await patch(body)).status).toBe(400);
});
it("requires authentication and the exact application origin", async () => {
  expect((await patch({ fullName: "Changed" }, false)).status).toBe(401);
  expect((await patch({ fullName: "Changed" }, true, "https://attacker.example")).status).toBe(403);
});
it("lets other roles edit their name but forbids candidate-only settings", async () => {
  actor = await makeUser(t.db, { role: "HR" });
  expect((await patch({ fullName: "HR Name" })).status).toBe(200);
  expect((await patch({ privacyDiscoverable: false })).status).toBe(403);
});
it("hides a related candidate from HR checks after discoverability is disabled", async () => {
  const hr = await makeUser(t.db, { role: "HR" });
  const org = await makeOrg(t.db, { status: "VERIFIED" });
  await t.db
    .insert(schema.orgMemberships)
    .values({ orgId: org.id, userId: hr.id, status: "APPROVED" });
  await t.db.insert(schema.offers).values({
    publicCode: `OT-PROFILE-${actor.id}`,
    source: "ISSUED",
    verificationStatus: "VERIFIED",
    candidateId: actor.id,
    candidateEmail: actor.email,
    orgId: org.id,
  });
  expect((await checkOtherOffers(t.db, hr, actor.email)).candidateKnown).toBe(false);
  expect((await patch({ privacyDiscoverable: true })).status).toBe(200);
  expect((await checkOtherOffers(t.db, hr, actor.email)).candidateKnown).toBe(true);
  expect((await patch({ privacyDiscoverable: false })).status).toBe(200);
  expect(await checkOtherOffers(t.db, hr, actor.email)).toEqual({
    candidateKnown: false,
    verifiedOtherOffers: null,
  });
});

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schema } from "../../src/server/db/client";
import { checkOrganizationDns } from "../../src/server/services/organization-dns";
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
it("records DNS evidence and audit without automatically verifying the organization", async () => {
  const admin = await makeUser(t.db, { role: "PLATFORM_ADMIN" });
  const org = await makeOrg(t.db, { status: "PENDING", dnsToken: "public-proof" });
  expect(
    (
      await checkOrganizationDns(t.db, admin, org.id, async () => [
        ["offertrust-verification=public-proof"],
      ])
    ).result,
  ).toBe("FOUND");
  const [saved] = await t.db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.id, org.id));
  expect(saved).toMatchObject({ status: "PENDING", dnsCheckResult: "FOUND" });
  expect(saved!.dnsCheckAt).toBeInstanceOf(Date);
  const events = await t.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.targetId, org.id));
  expect(events.map((event) => event.action)).toEqual(["ORG_DNS_CHECKED"]);
  expect(JSON.stringify(events)).not.toContain("public-proof");
});
it("prevents other roles from checking organization DNS", async () => {
  const actor = await makeUser(t.db, { role: "COMPANY_ADMIN" });
  const org = await makeOrg(t.db, { adminUserId: actor.id });
  await expect(checkOrganizationDns(t.db, actor, org.id, async () => [])).rejects.toMatchObject({
    status: 403,
  });
});

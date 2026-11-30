import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { blacklistEntries, fraudReports } from "../../src/server/db/schema/fraud";
import { AppError } from "../../src/server/http/errors";
import { assertNotBlacklisted, isBlacklisted } from "../../src/server/services/blacklist-guard";
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());

async function entry(
  type: "ORGANIZATION" | "CANDIDATE_USER" | "HR_USER",
  subjectId: string,
  status: "ACTIVE" | "UNDER_APPEAL" | "OVERTURNED",
) {
  const admin = await makeUser(t.db, { role: "PLATFORM_ADMIN" });
  const reporter = await makeUser(t.db);
  const [r] = await t.db
    .insert(fraudReports)
    .values({
      reporterId: reporter.id,
      subjectType: type,
      subjectRef: subjectId,
      category: "OTHER",
      description: "d".repeat(30),
      status: "SUBSTANTIATED",
    })
    .returning();
  await t.db.insert(blacklistEntries).values({
    fraudReportId: r.id,
    subjectType: type,
    subjectId,
    reason: "r".repeat(20),
    createdBy: admin.id,
    status,
  });
}

describe("assertNotBlacklisted", () => {
  for (const [label, status, blocked] of [
    ["ACTIVE", "ACTIVE", true],
    ["UNDER_APPEAL", "UNDER_APPEAL", true],
    ["OVERTURNED", "OVERTURNED", false],
  ] as const) {
    it(`${label}: ${blocked ? "throws FORBIDDEN" : "passes"} for ORG and USER`, async () => {
      const org = await makeOrg(t.db);
      const user = await makeUser(t.db);
      await entry("ORGANIZATION", org.id, status);
      await entry("CANDIDATE_USER", user.id, status);
      for (const s of [
        { type: "ORG", id: org.id },
        { type: "USER", id: user.id },
      ] as const) {
        const run = assertNotBlacklisted(t.db, s);
        if (blocked) {
          await expect(run).rejects.toMatchObject({ code: "FORBIDDEN" });
          await expect(run).rejects.toBeInstanceOf(AppError);
        } else await expect(run).resolves.toBeUndefined();
      }
    });
  }

  it("passes for subjects with no entry, and an org entry does not block a user with the same id kind", async () => {
    const user = await makeUser(t.db);
    expect(await isBlacklisted(t.db, { type: "USER", id: user.id })).toBe(false);
    const org = await makeOrg(t.db);
    await entry("ORGANIZATION", org.id, "ACTIVE");
    expect(await isBlacklisted(t.db, { type: "USER", id: org.id })).toBe(false);
  });
});

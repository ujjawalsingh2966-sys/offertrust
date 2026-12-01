import { afterAll, beforeAll, expect, it, vi } from "vitest";
const proof = vi.hoisted(() => ({
  verify: vi.fn<(...args: unknown[]) => Promise<string | null>>(async () => "legacy-uid"),
}));
vi.mock("../../src/server/integrations/firebase-admin", () => ({
  verifyRecoveryIdentity: proof.verify,
}));
import { recoverIdentity } from "../../src/server/services/auth";
import { createTestDb, makeUser } from "../helpers/test-db";
import { hashPassword } from "../../src/server/security/password";
import { schema } from "../../src/server/db/client";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
it("requires both proofs, records the binding, and creates no session", async () => {
  const u = await makeUser(t.db, { passwordHash: await hashPassword("a-secure-password") });
  await expect(
    recoverIdentity(t.db, { email: u.email, password: "wrong-password", idToken: "proof" }),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(proof.verify).not.toHaveBeenCalled();
  proof.verify.mockResolvedValueOnce(null);
  await expect(
    recoverIdentity(t.db, { email: u.email, password: "a-secure-password", idToken: "invalid" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    recoverIdentity(t.db, { email: u.email, password: "a-secure-password", idToken: "proof" }),
  ).resolves.toEqual({ recovered: true });
  expect((await t.db.select().from(schema.users))[0]).toMatchObject({
    emailVerified: true,
    firebaseUid: "legacy-uid",
  });
  expect(await t.db.select().from(schema.sessions)).toHaveLength(0);
});
it("does not bind one provider identity to a second application account", async () => {
  const u = await makeUser(t.db, { passwordHash: await hashPassword("a-secure-password") });
  await expect(
    recoverIdentity(t.db, { email: u.email, password: "a-secure-password", idToken: "proof" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

import { afterAll, beforeAll, expect, it, vi } from "vitest";
const provider = vi.hoisted(() => ({ create: vi.fn(async () => "verification-token") }));
vi.mock("../../src/server/integrations/firebase-admin", () => ({
  isFirebaseConfigured: () => true,
  createVerificationCustomToken: provider.create,
  isFirebaseEmailVerified: async () => false,
  verifyFirebaseEmailToken: async () => null,
}));
import { createTestDb, makeUser } from "../helpers/test-db";
import { hashPassword } from "../../src/server/security/password";
import { resendVerification } from "../../src/server/services/auth";
import { schema } from "../../src/server/db/client";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
it("requires the pending account password and creates no session", async () => {
  const u = await makeUser(t.db, { passwordHash: await hashPassword("recovery-password") });
  await expect(
    resendVerification(t.db, { email: u.email, password: "wrong-password" }),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(provider.create).not.toHaveBeenCalled();
  expect(await resendVerification(t.db, { email: u.email, password: "recovery-password" })).toEqual(
    { firebaseCustomToken: "verification-token" },
  );
  expect(provider.create).toHaveBeenCalledWith(u.email, u.id, null);
  expect(await t.db.select().from(schema.sessions)).toHaveLength(0);
});
it("enforces a persistent per-account resend budget", async () => {
  const u = await makeUser(t.db, { passwordHash: await hashPassword("recovery-password") });
  for (let i = 0; i < 3; i++)
    await resendVerification(t.db, { email: u.email, password: "recovery-password" });
  await expect(
    resendVerification(t.db, { email: u.email, password: "recovery-password" }),
  ).rejects.toMatchObject({ code: "RATE_LIMITED" });
});

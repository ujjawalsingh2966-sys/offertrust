import { afterAll, beforeAll, expect, it, vi } from "vitest";
const token = vi.hoisted(() => ({
  verify: vi.fn<() => Promise<{ email: string; uid: string } | null>>(),
}));
vi.mock("../../src/server/integrations/firebase-admin", () => ({
  isFirebaseConfigured: () => true,
  verifyFirebaseEmailToken: token.verify,
}));
import { createTestDb, makeUser } from "../helpers/test-db";
import { verifyEmailWithToken } from "../../src/server/services/auth";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
it("rejects a verified email token for an unrelated UID", async () => {
  const u = await makeUser(t.db);
  token.verify.mockResolvedValue({ email: u.email, uid: "unrelated-provider-identity" });
  await expect(verifyEmailWithToken(t.db, "proof")).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
  });
  token.verify.mockResolvedValue({ email: u.email, uid: u.id });
  await expect(verifyEmailWithToken(t.db, "proof")).resolves.toEqual({ verified: true });
});
it("permits explicitly recovered identities but rejects disabled app accounts", async () => {
  const u = await makeUser(t.db, { firebaseUid: "recovered-owner" });
  token.verify.mockResolvedValue({ email: u.email, uid: "recovered-owner" });
  await expect(verifyEmailWithToken(t.db, "proof")).resolves.toEqual({ verified: true });
  const suspended = await makeUser(t.db, { status: "SUSPENDED" });
  token.verify.mockResolvedValue({ email: suspended.email, uid: suspended.id });
  await expect(verifyEmailWithToken(t.db, "proof")).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
  });
});

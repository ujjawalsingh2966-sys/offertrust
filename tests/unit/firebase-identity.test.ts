import { afterEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({
  getUserByEmail: vi.fn(),
  verifyIdToken: vi.fn(),
  getUser: vi.fn(),
  createUser: vi.fn(),
  createCustomToken: vi.fn(async () => "test-token"),
}));
vi.mock("firebase-admin/app", () => ({
  getApps: () => [{}],
  cert: vi.fn(),
  initializeApp: vi.fn(),
}));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => sdk }));
import {
  createVerificationCustomToken,
  isFirebaseEmailVerified,
  verifyRecoveryIdentity,
} from "../../src/server/integrations/firebase-admin";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function configured() {
  vi.stubEnv("FIREBASE_PROJECT_ID", "test");
  vi.stubEnv("FIREBASE_CLIENT_EMAIL", "test@example.test");
  vi.stubEnv("FIREBASE_PRIVATE_KEY", "test");
}
describe("verification identity binding", () => {
  it("never grants an existing unrelated Firebase identity by email", async () => {
    configured();
    sdk.getUserByEmail.mockResolvedValue({ uid: "someone-else", emailVerified: true });
    await expect(
      createVerificationCustomToken("owner@example.test", "application-user"),
    ).rejects.toThrow("ownership recovery");
    expect(sdk.createCustomToken).not.toHaveBeenCalled();
    expect(await isFirebaseEmailVerified("owner@example.test", "application-user")).toBe(false);
  });
  it("creates new provider users using the application account identity", async () => {
    configured();
    sdk.getUserByEmail.mockRejectedValue({ code: "auth/user-not-found" });
    sdk.createUser.mockResolvedValue({ uid: "application-user" });
    expect(await createVerificationCustomToken("owner@example.test", "application-user")).toBe(
      "test-token",
    );
    expect(sdk.createUser).toHaveBeenCalledWith({
      uid: "application-user",
      email: "owner@example.test",
    });
  });
  it("does not turn provider outages into new identities", async () => {
    configured();
    sdk.getUserByEmail.mockRejectedValue({ code: "auth/internal-error" });
    await expect(
      createVerificationCustomToken("owner@example.test", "application-user"),
    ).rejects.toBeDefined();
    expect(sdk.createUser).not.toHaveBeenCalled();
  });
});

it("requires recent independent Google proof and revocation checking for recovery", async () => {
  configured();
  const now = Date.now();
  const valid = {
    uid: "legacy",
    email: "owner@example.test",
    email_verified: true,
    auth_time: Math.floor(now / 1000),
    firebase: { sign_in_provider: "google.com" },
  };
  sdk.verifyIdToken.mockResolvedValue(valid);
  sdk.getUser.mockResolvedValue({
    uid: "legacy",
    email: "owner@example.test",
    emailVerified: true,
    disabled: false,
  });
  expect(await verifyRecoveryIdentity("proof", "owner@example.test", now)).toBe("legacy");
  expect(sdk.verifyIdToken).toHaveBeenCalledWith("proof", true);
  for (const bad of [
    { ...valid, firebase: { sign_in_provider: "custom" } },
    { ...valid, auth_time: valid.auth_time - 600 },
    { ...valid, email: "other@example.test" },
    { ...valid, email_verified: false },
  ]) {
    sdk.verifyIdToken.mockResolvedValue(bad);
    expect(await verifyRecoveryIdentity("proof", "owner@example.test", now)).toBeNull();
  }
});
it("uses a recovered UID only when already explicitly bound", async () => {
  configured();
  sdk.getUserByEmail.mockResolvedValue({ uid: "legacy", emailVerified: true });
  expect(await createVerificationCustomToken("owner@example.test", "app", "legacy")).toBe(
    "test-token",
  );
  expect(await isFirebaseEmailVerified("owner@example.test", "app", "legacy")).toBe(true);
});

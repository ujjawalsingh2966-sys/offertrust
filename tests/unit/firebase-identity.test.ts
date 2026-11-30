import { afterEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({
  getUserByEmail: vi.fn(),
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

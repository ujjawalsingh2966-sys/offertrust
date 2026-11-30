import { describe, expect, it } from "vitest";
import {
  hashPassword,
  validatePasswordPolicy,
  verifyDummy,
  verifyPassword,
} from "../../src/server/security/password";

describe("password", () => {
  it("hashes with Argon2id params and verifies", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, "correct horse battery")).toBe(true);
  });

  it("rejects a wrong password and salts each hash", async () => {
    const [a, b] = await Promise.all([
      hashPassword("same-password-1"),
      hashPassword("same-password-1"),
    ]);
    expect(a).not.toBe(b);
    expect(await verifyPassword(a, "same-password-2")).toBe(false);
  });

  it("returns false for malformed hashes without throwing", async () => {
    await expect(verifyPassword("not-a-hash", "whatever-long")).resolves.toBe(false);
    await expect(verifyPassword("", "whatever-long")).resolves.toBe(false);
  });

  it("verifyDummy always returns false", async () => {
    await expect(verifyDummy("anything-at-all")).resolves.toBe(false);
  });

  it("enforces 10-128 character bounds", () => {
    expect(validatePasswordPolicy("a".repeat(9))).toMatch(/10/);
    expect(validatePasswordPolicy("a".repeat(10))).toBeNull();
    expect(validatePasswordPolicy("a".repeat(128))).toBeNull();
    expect(validatePasswordPolicy("a".repeat(129))).toMatch(/128/);
  });
});

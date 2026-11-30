import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getPublicKeyPem,
  parsePrivateKey,
  sign,
  verify,
  type SigningPayload,
} from "../../src/server/security/signing";

const newKey = () =>
  generateKeyPairSync("ed25519")
    .privateKey.export({ type: "pkcs8", format: "der" })
    .toString("base64");

const privateKey = newKey();
const publicPem = getPublicKeyPem(privateKey);
const payload: SigningPayload = {
  offerCode: "OT-ABCD-2345",
  letterHash: "a".repeat(64),
  organizationId: "org-1",
  issueDate: "2026-05-01",
};

describe("signing", () => {
  it("verifies an untampered payload", () => {
    expect(verify(payload, sign(payload, privateKey), publicPem)).toBe(true);
  });

  it("rejects a payload changed in any field", () => {
    const sig = sign(payload, privateKey);
    for (const field of Object.keys(payload) as (keyof SigningPayload)[]) {
      expect(verify({ ...payload, [field]: payload[field] + "x" }, sig, publicPem)).toBe(false);
    }
  });

  it("does not let a value move between fields", () => {
    const sig = sign(payload, privateKey);
    const shifted = { ...payload, offerCode: "OT-ABCD", letterHash: "-2345" + payload.letterHash };
    expect(verify(shifted, sig, publicPem)).toBe(false);
  });

  it("rejects a signature checked against a different key, or a corrupt signature", () => {
    const sig = sign(payload, privateKey);
    expect(verify(payload, sig, getPublicKeyPem(newKey()))).toBe(false);
    expect(verify(payload, "not-a-signature", publicPem)).toBe(false);
    expect(verify(payload, sig, "not a pem")).toBe(false);
  });

  it("rejects a private key that is not Ed25519 PKCS8", () => {
    expect(() => parsePrivateKey("garbage")).toThrow("Ed25519");
  });
});

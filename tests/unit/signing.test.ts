import { generateKeyPairSync } from "node:crypto";
import fc from "fast-check";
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

  // Property 1: Ed25519 signature round trip and tamper detection
  it("property: signs and verifies arbitrary payloads and rejects tampered fields or wrong key", () => {
    const hex64 = fc
      .uint8Array({ minLength: 32, maxLength: 32 })
      .map((bytes) => Buffer.from(bytes).toString("hex"));
    const payloadArb: fc.Arbitrary<SigningPayload> = fc.record({
      offerCode: fc.string({ minLength: 1, maxLength: 40 }),
      letterHash: hex64,
      organizationId: fc.string({ minLength: 1, maxLength: 64 }),
      issueDate: fc.string({ minLength: 1, maxLength: 20 }),
    });

    fc.assert(
      fc.property(payloadArb, fc.nat(), (p, pick) => {
        const priv = newKey();
        const pub = getPublicKeyPem(priv);
        const wrongPub = getPublicKeyPem(newKey());
        const sig = sign(p, priv);

        expect(verify(p, sig, pub)).toBe(true);
        expect(verify(p, sig, wrongPub)).toBe(false);

        const pos = pick % p.letterHash.length;
        const flippedChar = p.letterHash[pos] === "0" ? "1" : "0";
        const tamperedHash = p.letterHash.slice(0, pos) + flippedChar + p.letterHash.slice(pos + 1);

        expect(verify({ ...p, offerCode: `${p.offerCode}x` }, sig, pub)).toBe(false);
        expect(verify({ ...p, letterHash: tamperedHash }, sig, pub)).toBe(false);
        expect(verify({ ...p, organizationId: `${p.organizationId}x` }, sig, pub)).toBe(false);
        expect(verify({ ...p, issueDate: `${p.issueDate}x` }, sig, pub)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

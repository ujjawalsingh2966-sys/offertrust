import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decodeKey32, decrypt, encrypt } from "../../src/server/security/crypto";

const key = randomBytes(32);
const plain = Buffer.from("%PDF-1.7 offer letter bytes");

function flip(buf: Buffer, i = 0) {
  const copy = Buffer.from(buf);
  copy[i] ^= 1;
  return copy;
}

describe("crypto", () => {
  it("round-trips, with a 12-byte IV that differs per call", () => {
    const a = encrypt(plain, key);
    expect(a.iv).toHaveLength(12);
    expect(a.ciphertext.equals(plain)).toBe(false);
    expect(decrypt(a, key).equals(plain)).toBe(true);
    expect(encrypt(plain, key).iv.equals(a.iv)).toBe(false);
  });

  it("round-trips empty input", () => {
    expect(decrypt(encrypt(Buffer.alloc(0), key), key)).toHaveLength(0);
  });

  it("throws one generic error for wrong key, flipped ciphertext, IV or tag", () => {
    const e = encrypt(plain, key);
    const bad = [
      () => decrypt(e, randomBytes(32)),
      () => decrypt({ ...e, ciphertext: flip(e.ciphertext) }, key),
      () => decrypt({ ...e, iv: flip(e.iv) }, key),
      () => decrypt({ ...e, tag: flip(e.tag) }, key),
      () => decrypt({ ...e, iv: e.iv.subarray(1) }, key),
      () => decrypt({ ...e, tag: e.tag.subarray(1) }, key),
    ];
    for (const attempt of bad) expect(attempt).toThrow("Document could not be decrypted");
  });

  it("decodes 32-byte keys from base64 or hex and rejects others", () => {
    expect(decodeKey32(key.toString("base64")).equals(key)).toBe(true);
    expect(decodeKey32(key.toString("hex")).equals(key)).toBe(true);
    expect(() => decodeKey32("short")).toThrow();
  });
});

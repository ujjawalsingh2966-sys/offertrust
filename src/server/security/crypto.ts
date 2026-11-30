import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type Encrypted = { ciphertext: Buffer; iv: Buffer; tag: Buffer };

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Decodes a 32-byte key given as 64 hex characters or base64. Throws without echoing the value. */
export function decodeKey32(value: string): Buffer {
  const key = /^[0-9a-fA-F]{64}$/.test(value)
    ? Buffer.from(value, "hex")
    : Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error("Key must be 32 bytes (64 hex characters or base64)");
  return key;
}

/** AES-256-GCM with a fresh random 12-byte IV per call (45.1, 45.2). */
export function encrypt(bytes: Uint8Array, key: Buffer): Encrypted {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

/** Throws one generic error for any failure (wrong key, tampered ciphertext, IV or tag); no partial output (45.3). */
export function decrypt({ ciphertext, iv, tag }: Encrypted, key: Buffer): Buffer {
  try {
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error();
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Document could not be decrypted");
  }
}

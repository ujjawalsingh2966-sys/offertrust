import { hash, verify } from "@node-rs/argon2";

// Argon2id is the library default; cost params per Requirement 4.1 (>= 19 MiB, t=2, p=1).
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const hashPassword = (plain: string): Promise<string> => hash(plain, OPTIONS);

/** Never throws: a malformed hash or any library error is a failed verification. */
export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}

// Started at import so the first unknown-email login does not pay the hashing cost twice.
const dummyHash = hashPassword("dummy-password-for-timing-parity");

/** Equivalent work to a real verification, for unknown emails (Requirement 4.2). Always false. */
export async function verifyDummy(plain: string): Promise<false> {
  await verifyPassword(await dummyHash, plain);
  return false;
}

/** Returns an error message, or null when the password satisfies Requirement 1.3. */
export function validatePasswordPolicy(plain: string): string | null {
  const length = [...plain].length;
  return length < PASSWORD_MIN || length > PASSWORD_MAX
    ? `Password must be between ${PASSWORD_MIN} and ${PASSWORD_MAX} characters`
    : null;
}

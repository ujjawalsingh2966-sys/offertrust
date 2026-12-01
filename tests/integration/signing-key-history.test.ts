import { generateKeyPairSync } from "node:crypto";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
});
import { eq } from "drizzle-orm";
import { createTestDb, makeOrg } from "../helpers/test-db";
import { schema } from "../../src/server/db/client";
import {
  archiveLegacySigningKey,
  registerSigningKey,
  setSigningKeyStatus,
  listSigningKeys,
} from "../../src/server/services/signing-keys";
import {
  sign,
  signVersioned,
  getPublicKeyPem,
  verifyVersioned,
} from "../../src/server/security/signing";
import { publicVerify } from "../../src/server/services/verify";
const freshKey = () =>
  generateKeyPairSync("ed25519")
    .privateKey.export({ type: "pkcs8", format: "der" })
    .toString("base64");
const oldKey = freshKey(),
  newKey = freshKey();
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
it("retains legacy signatures through rotation, accepts retired keys and denies revoked keys", async () => {
  const org = await makeOrg(t.db, { status: "VERIFIED" });
  const old = {
    offerCode: "OLD-LETTER",
    letterHash: "a".repeat(64),
    organizationId: org.id,
    issueDate: "2026-12-01",
  };
  await t.db.insert(schema.offers).values({
    publicCode: old.offerCode,
    letterHash: old.letterHash,
    orgId: org.id,
    createdAt: new Date("2026-12-01T06:00:00Z"),
    source: "ISSUED",
    verificationStatus: "VERIFIED",
    validUntil: "2030-01-01",
    signature: sign(old, oldKey),
  });
  const archive = await archiveLegacySigningKey(t.db, oldKey);
  expect(archive).toMatchObject({ checked: 1, bound: 1, remaining: 0 });
  const key = await registerSigningKey(t.db, newKey);
  const current = { ...old, offerCode: "NEW-LETTER", letterHash: "b".repeat(64) };
  const signature = signVersioned(current, newKey, key.id);
  expect(verifyVersioned(current, signature, key.publicKeyPem, archive.keyId)).toBe(false);
  await t.db.insert(schema.offers).values({
    publicCode: current.offerCode,
    letterHash: current.letterHash,
    orgId: org.id,
    createdAt: new Date("2026-12-01T06:00:00Z"),
    source: "ISSUED",
    verificationStatus: "VERIFIED",
    validUntil: "2030-01-01",
    signature,
    signingKeyId: key.id,
    signatureVersion: 2,
  });
  await setSigningKeyStatus(t.db, archive.keyId, "RETIRED");
  expect(await publicVerify(t.db, { code: old.offerCode }, newKey)).toMatchObject({
    status: "VERIFIED",
    signatureValid: true,
  });
  expect(await publicVerify(t.db, { code: current.offerCode }, undefined)).toMatchObject({
    status: "VERIFIED",
    signatureValid: true,
  });
  await expect(registerSigningKey(t.db, oldKey)).rejects.toMatchObject({ code: "CONFLICT" });
  await setSigningKeyStatus(t.db, archive.keyId, "REVOKED");
  expect(await publicVerify(t.db, { code: old.offerCode }, newKey)).toMatchObject({
    status: "KEY_REVOKED",
    signatureValid: false,
  });
  await expect(setSigningKeyStatus(t.db, archive.keyId, "RETIRED")).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect(JSON.stringify(await listSigningKeys(t.db))).not.toContain(oldKey);
  expect(await listSigningKeys(t.db, key.id)).toHaveLength(1);
});
it("does not attribute invalid legacy signatures and fails closed on unavailable or substituted keys", async () => {
  const org = await makeOrg(t.db, { status: "VERIFIED" });
  await t.db.insert(schema.offers).values({
    publicCode: "INVALID-LEGACY",
    orgId: org.id,
    letterHash: "c".repeat(64),
    signature: "invalid",
    source: "ISSUED",
    verificationStatus: "VERIFIED",
    validUntil: "2030-01-01",
  });
  expect(await archiveLegacySigningKey(t.db, newKey)).toMatchObject({ bound: 0, remaining: 1 });
  const key = await registerSigningKey(t.db, newKey);
  await t.db
    .update(schema.signingKeys)
    .set({ publicKeyPem: getPublicKeyPem(freshKey()) })
    .where(eq(schema.signingKeys.id, key.id));
  expect(await publicVerify(t.db, { code: "NEW-LETTER" }, newKey)).toMatchObject({
    status: "INTEGRITY_FAILED",
    signatureValid: false,
  });
  await t.db.delete(schema.signingKeys).where(eq(schema.signingKeys.id, key.id));
  expect(await publicVerify(t.db, { code: "NEW-LETTER" }, newKey)).toMatchObject({
    status: "INTEGRITY_FAILED",
  });
});

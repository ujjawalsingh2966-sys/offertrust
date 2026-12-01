import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { signingKeys, type SigningKeyStatus } from "../db/schema/signing-keys";
import { offers } from "../db/schema/offers";
import {
  getPublicKeyPem,
  signingKeyId,
  verify,
  verifyVersioned,
  type SigningPayload,
} from "../security/signing";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";

export async function registerSigningKey(db: Db | Tx, privateKey: string) {
  const publicKeyPem = getPublicKeyPem(privateKey);
  const id = signingKeyId(publicKeyPem);
  await db.insert(signingKeys).values({ id, publicKeyPem }).onConflictDoNothing();
  const [key] = await db.select().from(signingKeys).where(eq(signingKeys.id, id)).for("share");
  if (!key || key.publicKeyPem !== publicKeyPem || key.status !== "ACTIVE")
    throw new AppError("CONFLICT", "Configured signing key is not active");
  return key;
}
export async function listSigningKeys(db: Db, id?: string) {
  return db
    .select({
      id: signingKeys.id,
      publicKeyPem: signingKeys.publicKeyPem,
      status: signingKeys.status,
      createdAt: signingKeys.createdAt,
      changedAt: signingKeys.changedAt,
    })
    .from(signingKeys)
    .where(id ? eq(signingKeys.id, id) : undefined)
    .orderBy(asc(signingKeys.id))
    .limit(50);
}
export async function setSigningKeyStatus(
  db: Db,
  id: string,
  status: Exclude<SigningKeyStatus, "ACTIVE">,
) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new AppError("VALIDATION_ERROR", "Invalid key ID");
  return db.transaction(async (tx) => {
    const [key] = await tx.select().from(signingKeys).where(eq(signingKeys.id, id)).for("update");
    if (!key) throw new AppError("NOT_FOUND", "Signing key not found");
    if (key.status === "REVOKED" && status !== "REVOKED")
      throw new AppError("CONFLICT", "Revoked keys cannot be restored");
    if (key.status === status) return;
    await tx
      .update(signingKeys)
      .set({ status, changedAt: new Date() })
      .where(eq(signingKeys.id, id));
    await appendAudit(tx, {
      actorRole: "SYSTEM",
      action: "SIGNING_KEY_STATUS_CHANGED",
      targetType: "SIGNING_KEY",
      targetId: id,
      metadata: { from: key.status, to: status },
    });
  });
}
export async function verifyRegisteredSignature(
  db: Db,
  row: { signingKeyId: string | null; signatureVersion: number; signature: string | null },
  payload: SigningPayload,
  legacyPrivateKey?: string,
): Promise<"VALID" | "INVALID" | "REVOKED"> {
  if (!row.signature) return "INVALID";
  if (row.signingKeyId) {
    const [key] = await db.select().from(signingKeys).where(eq(signingKeys.id, row.signingKeyId));
    if (!key) return "INVALID";
    if (key.status === "REVOKED") return "REVOKED";
    try {
      if (signingKeyId(key.publicKeyPem) !== key.id) return "INVALID";
    } catch {
      return "INVALID";
    }
    const valid =
      row.signatureVersion === 2
        ? verifyVersioned(payload, row.signature, key.publicKeyPem, key.id)
        : row.signatureVersion === 1 && verify(payload, row.signature, key.publicKeyPem);
    return valid ? "VALID" : "INVALID";
  }
  if (row.signatureVersion !== 1 || !legacyPrivateKey) return "INVALID";
  try {
    const publicKeyPem = getPublicKeyPem(legacyPrivateKey);
    const [record] = await db
      .select()
      .from(signingKeys)
      .where(eq(signingKeys.id, signingKeyId(publicKeyPem)));
    if (record?.status === "REVOKED") return "REVOKED";
    return verify(payload, row.signature, publicKeyPem) ? "VALID" : "INVALID";
  } catch {
    return "INVALID";
  }
}
/** Explicit operator migration, before replacing the current private key. No unverified rows are attributed. */
export async function archiveLegacySigningKey(db: Db, privateKey: string) {
  const key = await registerSigningKey(db, privateKey);
  let cursor: string | undefined;
  let checked = 0,
    bound = 0;
  for (let batch = 0; batch < 100; batch++) {
    const rows = await db
      .select()
      .from(offers)
      .where(
        and(
          eq(offers.source, "ISSUED"),
          isNull(offers.signingKeyId),
          eq(offers.signatureVersion, 1),
          cursor ? gt(offers.id, cursor) : undefined,
        ),
      )
      .orderBy(asc(offers.id))
      .limit(100);
    if (!rows.length) break;
    for (const row of rows) {
      checked++;
      cursor = row.id;
      if (!row.orgId || !row.letterHash || !row.signature) continue;
      const date = new Date(row.createdAt.getTime() + 330 * 60000).toISOString().slice(0, 10);
      if (
        !verify(
          {
            offerCode: row.publicCode,
            letterHash: row.letterHash,
            organizationId: row.orgId,
            issueDate: date,
          },
          row.signature,
          key.publicKeyPem,
        )
      )
        continue;
      await db.transaction(async (tx) => {
        const changed = await tx
          .update(offers)
          .set({ signingKeyId: key.id })
          .where(
            and(
              eq(offers.id, row.id),
              isNull(offers.signingKeyId),
              eq(offers.signature, row.signature!),
              eq(offers.signatureVersion, 1),
              eq(offers.letterHash, row.letterHash!),
            ),
          )
          .returning({ id: offers.id });
        if (changed.length) {
          bound++;
          await appendAudit(tx, {
            actorRole: "SYSTEM",
            action: "LEGACY_SIGNATURE_BOUND",
            targetType: "OFFER",
            targetId: row.id,
            metadata: { keyId: key.id },
          });
        }
      });
    }
  }
  const [remaining] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(offers)
    .where(
      and(eq(offers.source, "ISSUED"), isNull(offers.signingKeyId), eq(offers.signatureVersion, 1)),
    );
  return { keyId: key.id, checked, bound, remaining: remaining.count };
}

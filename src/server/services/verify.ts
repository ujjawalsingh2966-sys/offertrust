import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { blacklistEntries } from "../db/schema/fraud";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { verifyRegisteredSignature } from "./signing-keys";
import { expireStaleOffers, istDate } from "./offers";

export type PublicVerifyResult = {
  status:
    | "VERIFIED"
    | "EXPIRED"
    | "REJECTED"
    | "CODE_HASH_MISMATCH"
    | "NOT_REGISTERED"
    | "INTEGRITY_FAILED"
    | "RESTRICTED"
    | "KEY_REVOKED";
  issuer?: { name: string; blacklisted: boolean; underAppeal?: boolean };
  role?: string;
  issuedOn?: string;
  signatureValid?: boolean;
};

async function issuerOf(db: Db, orgId: string | null): Promise<PublicVerifyResult["issuer"]> {
  if (!orgId) return undefined;
  const [org] = await db
    .select({ name: organizations.legalName })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  if (!org) return undefined;
  const [entry] = await db
    .select({ status: blacklistEntries.status })
    .from(blacklistEntries)
    .where(
      and(
        eq(blacklistEntries.subjectId, orgId),
        eq(blacklistEntries.subjectType, "ORGANIZATION"),
        inArray(blacklistEntries.status, ["ACTIVE", "UNDER_APPEAL"]),
      ),
    );
  return {
    name: org.name,
    blacklisted: !!entry,
    ...(entry?.status === "UNDER_APPEAL" && { underAppeal: true }),
  };
}

/**
 * Public, unauthenticated lookup (Requirement 19). Returns a fixed whitelist of fields: never compensation,
 * candidate identity or internal ids.
 */
export async function publicVerify(
  db: Db,
  input: { sha256?: string; code?: string },
  signingKey: string | undefined = process.env.SIGNING_PRIVATE_KEY,
  now = new Date(),
): Promise<PublicVerifyResult> {
  await expireStaleOffers(db, now);
  const code = input.code?.trim().toUpperCase();
  if (!input.sha256 && !code) return { status: "NOT_REGISTERED" };
  const matches = await db
    .select()
    .from(offers)
    .where(input.sha256 ? eq(offers.letterHash, input.sha256) : eq(offers.publicCode, code!))
    .orderBy(asc(offers.createdAt));
  const rank = (offer: (typeof matches)[number]) =>
    offer.source === "ISSUED"
      ? 0
      : offer.verificationStatus === "VERIFIED"
        ? 1
        : offer.verificationStatus === "REJECTED"
          ? 2
          : 9;
  const hit = matches.filter((offer) => rank(offer) < 9).sort((a, b) => rank(a) - rank(b))[0];
  if (!hit) {
    if (code && input.sha256) {
      const [issued] = await db
        .select()
        .from(offers)
        .where(and(eq(offers.publicCode, code), eq(offers.source, "ISSUED")));
      if (issued) return { status: "CODE_HASH_MISMATCH", issuer: await issuerOf(db, issued.orgId) };
    }
    return { status: "NOT_REGISTERED" };
  }
  if (code && code !== hit.publicCode.toUpperCase())
    return { status: "CODE_HASH_MISMATCH", issuer: await issuerOf(db, hit.orgId) };
  let signatureValid: boolean | undefined;
  let keyRevoked = false;
  if (hit.source === "ISSUED" && hit.orgId && hit.letterHash) {
    const trust = await verifyRegisteredSignature(
      db,
      hit,
      {
        offerCode: hit.publicCode,
        letterHash: hit.letterHash,
        organizationId: hit.orgId,
        issueDate: istDate(hit.createdAt),
      },
      signingKey,
    );
    signatureValid = trust === "VALID";
    keyRevoked = trust === "REVOKED";
  }
  const issuer = await issuerOf(db, hit.orgId);
  if (hit.source === "ISSUED" && signatureValid !== true) signatureValid = false;
  return {
    status: issuer?.blacklisted
      ? "RESTRICTED"
      : keyRevoked
        ? "KEY_REVOKED"
        : signatureValid === false
          ? "INTEGRITY_FAILED"
          : hit.verificationStatus === "PENDING_VERIFICATION"
            ? "NOT_REGISTERED"
            : hit.verificationStatus,
    issuer,
    ...(hit.roleTitle && { role: hit.roleTitle }),
    issuedOn: istDate(hit.createdAt),
    ...(signatureValid !== undefined && { signatureValid }),
  };
}

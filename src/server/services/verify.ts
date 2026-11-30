import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { blacklistEntries } from "../db/schema/fraud";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { getPublicKeyPem, verify } from "../security/signing";
import { istDate } from "./offers";

export type PublicVerifyResult = {
  status: "VERIFIED" | "EXPIRED" | "REJECTED" | "CODE_HASH_MISMATCH" | "NOT_REGISTERED";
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
  input: { sha256: string; code?: string },
  signingKey: string | undefined = process.env.SIGNING_PRIVATE_KEY,
): Promise<PublicVerifyResult> {
  const code = input.code?.trim().toUpperCase();
  const byHash = await db
    .select()
    .from(offers)
    .where(eq(offers.letterHash, input.sha256))
    .orderBy(asc(offers.createdAt));
  // Issued record first, then an HR-verified upload, then a rejected upload; pending uploads are not public.
  const rank = (o: (typeof byHash)[number]) =>
    o.source === "ISSUED"
      ? 0
      : o.verificationStatus === "VERIFIED"
        ? 1
        : o.verificationStatus === "REJECTED"
          ? 2
          : 9;
  const hit = byHash.filter((o) => rank(o) < 9).sort((a, b) => rank(a) - rank(b))[0];

  if (!hit) {
    if (code) {
      const [issued] = await db
        .select()
        .from(offers)
        .where(and(eq(offers.publicCode, code), eq(offers.source, "ISSUED")));
      if (issued) return { status: "CODE_HASH_MISMATCH", issuer: await issuerOf(db, issued.orgId) };
    }
    return { status: "NOT_REGISTERED" };
  }
  if (code && code !== hit.publicCode.toUpperCase()) {
    return { status: "CODE_HASH_MISMATCH", issuer: await issuerOf(db, hit.orgId) };
  }

  let signatureValid: boolean | undefined;
  if (hit.source === "ISSUED" && hit.signature && hit.orgId && signingKey) {
    try {
      signatureValid = verify(
        {
          offerCode: hit.publicCode,
          letterHash: input.sha256,
          organizationId: hit.orgId,
          issueDate: istDate(hit.createdAt),
        },
        hit.signature,
        getPublicKeyPem(signingKey),
      );
    } catch {
      signatureValid = false;
    }
  }
  return {
    status:
      hit.verificationStatus === "PENDING_VERIFICATION" ? "NOT_REGISTERED" : hit.verificationStatus,
    issuer: await issuerOf(db, hit.orgId),
    ...(hit.roleTitle && { role: hit.roleTitle }),
    issuedOn: istDate(hit.createdAt),
    ...(signatureValid !== undefined && { signatureValid }),
  };
}

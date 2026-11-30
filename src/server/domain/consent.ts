// Consent projection (Requirement 27). Pure: callers load grant and offer, this decides what may leave.

export const SHAREABLE_FIELDS = [
  "company",
  "role",
  "ctc",
  "fixed",
  "variable",
  "lifecycle_status",
  "verification_status",
] as const;

export type ShareableField = (typeof SHAREABLE_FIELDS)[number];

export type ConsentGrantView = {
  // string[] on purpose: values come from a text[] column, unknown names are ignored.
  grantedFields: readonly string[];
  grantedOfferIds: readonly string[];
  status: "ACTIVE" | "REVOKED";
  expiresAt: Date;
};

export type ConsentOfferView = Record<ShareableField, unknown> & {
  id: string;
};

/** FORBIDDEN when revoked, expired (now >= expiresAt), offer not granted, or offer not VERIFIED (27.3, 27.4). */
export function projectConsentFields(
  grant: ConsentGrantView,
  offer: ConsentOfferView,
  now: Date,
): Partial<Record<ShareableField, unknown>> | "FORBIDDEN" {
  if (
    grant.status !== "ACTIVE" ||
    now.getTime() >= grant.expiresAt.getTime() ||
    !grant.grantedOfferIds.includes(offer.id) ||
    offer.verification_status !== "VERIFIED"
  ) {
    return "FORBIDDEN";
  }
  const out: Partial<Record<ShareableField, unknown>> = {};
  for (const f of SHAREABLE_FIELDS) {
    if (grant.grantedFields.includes(f)) out[f] = offer[f];
  }
  return out;
}

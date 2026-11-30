import { describe, expect, it } from "vitest";
import {
  projectConsentFields,
  type ConsentGrantView,
  type ConsentOfferView,
} from "../../src/server/domain/consent";

const now = new Date("2025-01-10T00:00:00Z");
const offer: ConsentOfferView = {
  id: "o1",
  company: "Acme",
  role: "Engineer",
  ctc: 1200000,
  fixed: 900000,
  variable: 300000,
  lifecycle_status: "ACCEPTED",
  verification_status: "VERIFIED",
};
const grant: ConsentGrantView = {
  grantedFields: ["company", "ctc"],
  grantedOfferIds: ["o1"],
  status: "ACTIVE",
  expiresAt: new Date("2025-01-11T00:00:00Z"),
};

describe("projectConsentFields", () => {
  it("returns only granted fields", () => {
    expect(projectConsentFields(grant, offer, now)).toEqual({ company: "Acme", ctc: 1200000 });
  });

  it("ignores unknown granted field names", () => {
    const r = projectConsentFields(
      { ...grant, grantedFields: ["ctc", "candidate_email", "id"] },
      offer,
      now,
    );
    expect(r).toEqual({ ctc: 1200000 });
  });

  it("returns an empty object when no known field is granted", () => {
    expect(projectConsentFields({ ...grant, grantedFields: [] }, offer, now)).toEqual({});
  });

  it("is FORBIDDEN when revoked", () => {
    expect(projectConsentFields({ ...grant, status: "REVOKED" }, offer, now)).toBe("FORBIDDEN");
  });

  it("is FORBIDDEN for an ungranted offer", () => {
    expect(projectConsentFields(grant, { ...offer, id: "o2" }, now)).toBe("FORBIDDEN");
  });

  it("is FORBIDDEN for an offer that is not VERIFIED", () => {
    expect(
      projectConsentFields(grant, { ...offer, verification_status: "PENDING_VERIFICATION" }, now),
    ).toBe("FORBIDDEN");
  });

  it("is allowed 1 ms before expires_at and FORBIDDEN exactly at and after it", () => {
    const at = grant.expiresAt;
    expect(projectConsentFields(grant, offer, new Date(at.getTime() - 1))).not.toBe("FORBIDDEN");
    expect(projectConsentFields(grant, offer, at)).toBe("FORBIDDEN");
    expect(projectConsentFields(grant, offer, new Date(at.getTime() + 1))).toBe("FORBIDDEN");
  });
});

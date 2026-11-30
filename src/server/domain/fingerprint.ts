import { createHash } from "node:crypto";

export function normalizedRole(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

export function termsFingerprint(input: {
  orgId: string;
  candidateEmail: string;
  role: string;
  ctc: number;
  joiningDate: string;
}): string {
  // JSON array keeps field boundaries unambiguous.
  const canonical = JSON.stringify([
    input.orgId,
    input.candidateEmail.trim().toLowerCase(),
    normalizedRole(input.role),
    input.ctc,
    input.joiningDate,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

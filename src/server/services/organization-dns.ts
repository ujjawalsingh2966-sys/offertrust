import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import { checkDnsToken, type TxtLookup } from "../integrations/dns";
import { appendAudit } from "./audit";
import { requireUuid } from "./ids";
import type { SessionUser } from "./session";

export async function checkOrganizationDns(
  db: Db,
  actor: SessionUser,
  orgId: string,
  lookup?: TxtLookup,
) {
  if (actor.role !== "PLATFORM_ADMIN") throw new AppError("FORBIDDEN", "Not permitted");
  requireUuid(orgId, "Organization");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
  if (!org) throw new AppError("NOT_FOUND", "Organization not found");
  const result = await checkDnsToken(org.emailDomain, org.dnsToken, lookup);
  const checkedAt = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(organizations)
      .set({ dnsCheckResult: result, dnsCheckAt: checkedAt })
      .where(eq(organizations.id, org.id));
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "ORG_DNS_CHECKED",
      targetType: "organization",
      targetId: org.id,
      metadata: { result },
    });
  });
  return { result, checkedAt };
}

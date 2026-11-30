import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { orgMemberships, organizations } from "../db/schema/organizations";

/** The org of an APPROVED membership in a VERIFIED org; null for pending, revoked or unverified. */
export async function getApprovedHrOrgId(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ orgId: orgMemberships.orgId })
    .from(orgMemberships)
    .innerJoin(organizations, eq(organizations.id, orgMemberships.orgId))
    .where(
      and(
        eq(orgMemberships.userId, userId),
        eq(orgMemberships.status, "APPROVED"),
        eq(organizations.status, "VERIFIED"),
      ),
    )
    .limit(1);
  return row?.orgId ?? null;
}

/** The org this user administers (any status), or null. */
export async function getCompanyAdminOrgId(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.adminUserId, userId))
    .limit(1);
  return row?.id ?? null;
}

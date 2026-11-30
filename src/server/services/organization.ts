import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { users } from "../db/schema/identity";
import { orgMemberships, organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import { requireUuid } from "./ids";
import { notify } from "./notification";
import { getCompanyAdminOrgId } from "./membership";
import type { SessionUser } from "./session";

type Org = typeof organizations.$inferSelect;
export type OrgStatus = Org["status"];

export async function listVerifiedOrgs(db: Db) {
  return db
    .select({
      id: organizations.id,
      legalName: organizations.legalName,
      emailDomain: organizations.emailDomain,
    })
    .from(organizations)
    .where(eq(organizations.status, "VERIFIED"))
    .orderBy(asc(organizations.legalName));
}

export async function listOrgsByStatus(db: Db, status: OrgStatus) {
  return db
    .select({
      id: organizations.id,
      legalName: organizations.legalName,
      emailDomain: organizations.emailDomain,
      website: organizations.website,
      status: organizations.status,
      dnsCheckResult: organizations.dnsCheckResult,
      dnsCheckAt: organizations.dnsCheckAt,
      rejectionReason: organizations.rejectionReason,
      createdAt: organizations.createdAt,
      applicantName: users.fullName,
    })
    .from(organizations)
    .leftJoin(users, eq(users.id, organizations.adminUserId))
    .where(eq(organizations.status, status))
    .orderBy(asc(organizations.createdAt));
}

/** Platform admin decision; DNS result never decides (Req 7.4). CONFLICT unless PENDING (7.8). */
export async function decideOrg(
  db: Db,
  actor: SessionUser,
  orgId: string,
  decision: { verify: true } | { verify: false; reason: string },
): Promise<void> {
  requireUuid(orgId, "Organization");
  await db.transaction(async (tx) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId));
    if (!org) throw new AppError("NOT_FOUND", "Organization not found");
    const status = decision.verify ? "VERIFIED" : "REJECTED";
    const reason = decision.verify ? null : decision.reason;
    const rows = await tx
      .update(organizations)
      .set({ status, decidedBy: actor.id, decidedAt: new Date(), rejectionReason: reason })
      .where(and(eq(organizations.id, orgId), eq(organizations.status, "PENDING")))
      .returning({ id: organizations.id });
    if (rows.length === 0) throw new AppError("CONFLICT", "Organization is not pending");
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: decision.verify ? "ORG_VERIFIED" : "ORG_REJECTED",
      targetType: "organization",
      targetId: orgId,
      metadata: reason ? { reason } : {},
    });
    if (org.adminUserId) {
      await notify(tx, {
        userId: org.adminUserId,
        type: decision.verify ? "ORG_VERIFIED" : "ORG_REJECTED",
        title: decision.verify ? "Organization verified" : "Organization rejected",
        ...(reason && { body: reason }),
        link: "/company",
      });
    }
  });
}

async function adminOrgOrNotFound(db: Db, actor: SessionUser): Promise<string> {
  const orgId = await getCompanyAdminOrgId(db, actor.id);
  if (!orgId) throw new AppError("NOT_FOUND", "Organization not found");
  return orgId;
}

export async function listMembers(db: Db, actor: SessionUser) {
  const orgId = await adminOrgOrNotFound(db, actor);
  return db
    .select({
      id: orgMemberships.id,
      status: orgMemberships.status,
      createdAt: orgMemberships.createdAt,
      hrName: users.fullName,
      hrEmail: users.email,
    })
    .from(orgMemberships)
    .innerJoin(users, eq(users.id, orgMemberships.userId))
    .where(eq(orgMemberships.orgId, orgId))
    .orderBy(desc(orgMemberships.createdAt));
}

/** Own organization only; another organization's membership is NOT_FOUND (Req 8.5). */
export async function decideMembership(
  db: Db,
  actor: SessionUser,
  membershipId: string,
  action: "approve" | "revoke",
): Promise<void> {
  requireUuid(membershipId, "Membership");
  const orgId = await adminOrgOrNotFound(db, actor);
  await db.transaction(async (tx) => {
    const [m] = await tx
      .select()
      .from(orgMemberships)
      .where(and(eq(orgMemberships.id, membershipId), eq(orgMemberships.orgId, orgId)));
    if (!m) throw new AppError("NOT_FOUND", "Membership not found");
    const from = action === "approve" ? (["PENDING"] as const) : (["PENDING", "APPROVED"] as const);
    const status = action === "approve" ? "APPROVED" : "REVOKED";
    const rows = await tx
      .update(orgMemberships)
      .set({ status })
      .where(and(eq(orgMemberships.id, m.id), inArray(orgMemberships.status, [...from])))
      .returning({ id: orgMemberships.id });
    if (rows.length === 0) throw new AppError("CONFLICT", `Membership cannot be ${status}`);
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: `MEMBERSHIP_${status}`,
      targetType: "org_membership",
      targetId: m.id,
      metadata: { orgId, userId: m.userId },
    });
    await notify(tx, {
      userId: m.userId,
      type: `MEMBERSHIP_${status}`,
      title: status === "APPROVED" ? "HR membership approved" : "HR membership revoked",
      link: "/hr",
    });
  });
}

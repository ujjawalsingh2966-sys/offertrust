import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { auditEvents } from "../db/schema/audit";
import { appeals, fraudReports } from "../db/schema/fraud";
import { users } from "../db/schema/identity";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import type { SessionUser } from "./session";
import { expireStaleOffers } from "./offers";
import { count, roleExpr, summarizeOfferGroups, verified } from "./transparency";

const MAX_OFFER_ROWS = 500; // shortcut: no pagination, add limit/offset when an institution exceeds this

export async function getCoordinatorDashboard(db: Db, actor: SessionUser, k = 5) {
  if (actor.role !== "PLACEMENT_COORDINATOR" || !actor.institutionId) {
    throw new AppError("FORBIDDEN", "Not permitted");
  }
  await expireStaleOffers(db);
  // Scope is always the coordinator's own institution, via the offer's candidate.
  const scope = eq(users.institutionId, actor.institutionId);
  const [lifecycle, verification, rows, groups] = await Promise.all([
    db
      .select({ status: offers.lifecycleStatus, n: count })
      .from(offers)
      .innerJoin(users, eq(offers.candidateId, users.id))
      .where(and(scope, eq(offers.verificationStatus, "VERIFIED")))
      .groupBy(offers.lifecycleStatus),
    db
      .select({ status: offers.verificationStatus, n: count })
      .from(offers)
      .innerJoin(users, eq(offers.candidateId, users.id))
      .where(scope)
      .groupBy(offers.verificationStatus),
    db
      .select({
        company: organizations.legalName,
        role: roleExpr,
        lifecycleStatus: offers.lifecycleStatus,
        verificationStatus: offers.verificationStatus,
      })
      .from(offers)
      .innerJoin(users, eq(offers.candidateId, users.id))
      .leftJoin(organizations, eq(offers.orgId, organizations.id))
      .where(scope)
      .orderBy(desc(offers.createdAt))
      .limit(MAX_OFFER_ROWS),
    db
      .select({
        orgId: offers.orgId,
        company: organizations.legalName,
        role: roleExpr,
        candidateId: offers.candidateId,
        ctcTotal: offers.ctcTotal,
        createdAt: offers.createdAt,
        id: offers.id,
      })
      .from(offers)
      .innerJoin(users, eq(offers.candidateId, users.id))
      .innerJoin(organizations, eq(offers.orgId, organizations.id))
      .where(and(scope, verified))
      .orderBy(organizations.legalName, roleExpr, offers.orgId),
  ]);
  const tally = (r: Array<{ status: string; n: number }>) =>
    Object.fromEntries(r.map((x) => [x.status, x.n]));
  return {
    lifecycleFunnel: tally(lifecycle),
    verificationFunnel: tally(verification),
    offers: rows,
    compensation: summarizeOfferGroups(
      groups.map((r) => ({ ...r, groupKey: `${r.orgId}\0${r.role}` })),
      k,
    ),
  };
}

export async function getAdminDashboard(db: Db, actor: SessionUser) {
  if (actor.role !== "PLATFORM_ADMIN") throw new AppError("FORBIDDEN", "Not permitted");
  await expireStaleOffers(db);
  const one = async (q: Promise<Array<{ n: number }>>) => (await q)[0]!.n;
  const [pendingOrgs, pendingUploads, openReports, openAppeals, byRole, byStatus, recent] =
    await Promise.all([
      one(db.select({ n: count }).from(organizations).where(eq(organizations.status, "PENDING"))),
      one(
        db
          .select({ n: count })
          .from(offers)
          .where(
            and(
              eq(offers.source, "UPLOADED"),
              eq(offers.verificationStatus, "PENDING_VERIFICATION"),
              isNull(offers.orgId),
            ),
          ),
      ),
      one(
        db
          .select({ n: count })
          .from(fraudReports)
          .where(inArray(fraudReports.status, ["OPEN", "UNDER_INVESTIGATION"])),
      ),
      one(db.select({ n: count }).from(appeals).where(eq(appeals.status, "OPEN"))),
      db.select({ status: users.role, n: count }).from(users).groupBy(users.role),
      db
        .select({ status: offers.verificationStatus, n: count })
        .from(offers)
        .groupBy(offers.verificationStatus),
      db
        .select({ action: auditEvents.action, createdAt: auditEvents.createdAt })
        .from(auditEvents)
        .orderBy(desc(auditEvents.seq))
        .limit(10),
    ]);
  const tally = (r: Array<{ status: string; n: number }>) =>
    Object.fromEntries(r.map((x) => [x.status, x.n]));
  return {
    queues: { pendingOrgs, pendingUploads, openReports, openAppeals },
    usersByRole: tally(byRole),
    offersByVerificationStatus: tally(byStatus),
    recentAudit: recent,
  };
}

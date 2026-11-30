import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { auditEvents } from "../db/schema/audit";
import { blacklistEntries, fraudReports } from "../db/schema/fraud";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { suppressSmallGroups, type GroupStats } from "../domain/k-anonymity";
import { AppError } from "../http/errors";
import type { SessionUser } from "./session";
import { expireStaleOffers } from "./offers";

export type Stats = "NOT_ENOUGH_DATA" | GroupStats;
export type GroupRow = { company: string; role: string; verifiedOffers: number; stats: Stats };

export const count = sql<number>`count(*)::int`;
export const roleExpr = sql<string>`coalesce(${offers.normalizedRole}, ${offers.roleTitle})`;
export const verified = and(
  eq(offers.verificationStatus, "VERIFIED"),
  isNotNull(offers.ctcTotal),
  isNotNull(roleExpr),
);

/** Turns (company, role, ctcs[]) rows into rows whose compensation is suppressed below k. */
export function toGroupRows(
  rows: Array<{ company: string; role: string; ctcs: number[]; contributors?: number }>,
  k: number,
): GroupRow[] {
  const stats = suppressSmallGroups(
    Object.fromEntries(rows.map((r, i) => [String(i), { ctcs: r.ctcs }])),
    k,
  );
  return rows.map((r, i) => ({
    company: r.company,
    role: r.role,
    verifiedOffers: r.ctcs.length,
    stats:
      r.contributors !== undefined && r.contributors < k ? "NOT_ENOUGH_DATA" : stats[String(i)]!,
  }));
}

export async function getTransparency(db: Db, k = 5) {
  await expireStaleOffers(db);
  const [groups, [offerTotal], [orgTotal], [blacklisted], [reports], [head]] = await Promise.all([
    db
      .select({
        company: organizations.legalName,
        role: roleExpr,
        ctcs: sql<number[]>`array_agg(${offers.ctcTotal})`,
        contributors: sql<number>`count(distinct ${offers.candidateId})::int`,
      })
      .from(offers)
      .innerJoin(organizations, eq(offers.orgId, organizations.id))
      .where(verified)
      .groupBy(organizations.id, organizations.legalName, roleExpr)
      .orderBy(organizations.legalName, roleExpr),
    db.select({ n: count }).from(offers).where(eq(offers.verificationStatus, "VERIFIED")),
    db.select({ n: count }).from(organizations).where(eq(organizations.status, "VERIFIED")),
    db
      .select({ n: count })
      .from(blacklistEntries)
      .where(
        and(
          eq(blacklistEntries.subjectType, "ORGANIZATION"),
          inArray(blacklistEntries.status, ["ACTIVE", "UNDER_APPEAL"]),
        ),
      ),
    db
      .select({ n: count })
      .from(fraudReports)
      .where(inArray(fraudReports.status, ["OPEN", "UNDER_INVESTIGATION"])),
    db.select({ hash: auditEvents.hash }).from(auditEvents).orderBy(desc(auditEvents.seq)).limit(1),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    byCompanyRole: toGroupRows(groups, k),
    totals: {
      verifiedOffers: offerTotal!.n,
      organizations: orgTotal!.n,
      blacklistedOrgs: blacklisted!.n,
      openReports: reports!.n,
    },
    auditHeadHash: head?.hash ?? null,
  };
}

export async function getCompare(db: Db, actor: SessionUser, k = 5) {
  if (actor.role !== "CANDIDATE") throw new AppError("FORBIDDEN", "Not permitted");
  await expireStaleOffers(db);
  const own = await db
    .select({
      offerId: offers.id,
      company: organizations.legalName,
      role: roleExpr,
      ctcTotal: offers.ctcTotal,
      fixed: offers.ctcFixed,
      variable: offers.ctcVariable,
    })
    .from(offers)
    .leftJoin(organizations, eq(offers.orgId, organizations.id))
    .where(and(eq(offers.candidateId, actor.id), verified))
    .orderBy(desc(offers.createdAt));
  if (!own.length) return { offers: [] };

  const roles = [...new Set(own.map((o) => o.role))];
  const pool = await db
    .select({
      role: roleExpr,
      ctcs: sql<number[]>`array_agg(${offers.ctcTotal})`,
      contributors: sql<number>`count(distinct ${offers.candidateId})::int`,
    })
    .from(offers)
    .where(and(verified, inArray(roleExpr, roles)))
    .groupBy(roleExpr);
  const stats = toGroupRows(
    pool.map((p) => ({ company: "", ...p })),
    k,
  );
  const medianOf = (role: string) => {
    const s = stats.find((g) => g.role === role)?.stats;
    return s && s !== "NOT_ENOUGH_DATA" ? s.median : ("NOT_ENOUGH_DATA" as const);
  };
  return {
    offers: own.map((o) => ({
      offerId: o.offerId,
      company: o.company,
      role: o.role,
      ctcTotal: o.ctcTotal!,
      fixed: o.fixed,
      variable: o.variable,
      fixedPercent: o.fixed == null ? null : Math.round((o.fixed / o.ctcTotal!) * 100),
      roleMedian: medianOf(o.role),
    })),
  };
}

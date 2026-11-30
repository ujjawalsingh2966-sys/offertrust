import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { auditEvents } from "../db/schema/audit";
import { blacklistEntries, fraudReports } from "../db/schema/fraud";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import {
  latestOfferPerContributor,
  suppressSmallGroups,
  type GroupStats,
} from "../domain/k-anonymity";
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
  rows: Array<{
    company: string;
    role: string;
    ctcs: number[];
    verifiedOffers?: number;
    contributors?: number;
  }>,
  k: number,
): GroupRow[] {
  const stats = suppressSmallGroups(
    Object.fromEntries(rows.map((r, i) => [String(i), { ctcs: r.ctcs }])),
    k,
  );
  return rows.map((r, i) => ({
    company: r.company,
    role: r.role,
    verifiedOffers: r.verifiedOffers ?? r.ctcs.length,
    stats:
      r.contributors !== undefined && r.contributors < k ? "NOT_ENOUGH_DATA" : stats[String(i)]!,
  }));
}

export type GroupOfferRow = {
  groupKey: string;
  company: string;
  role: string;
  candidateId: string | null;
  ctcTotal: number | null;
  createdAt: Date | string;
  id: string;
};

/** Groups verified offers and computes k-anonymous stats from one latest offer per distinct contributor. */
export function summarizeOfferGroups(rows: readonly GroupOfferRow[], k: number): GroupRow[] {
  const grouped = new Map<string, { company: string; role: string; rows: GroupOfferRow[] }>();
  for (const row of rows) {
    let entry = grouped.get(row.groupKey);
    if (!entry) {
      entry = { company: row.company, role: row.role, rows: [] };
      grouped.set(row.groupKey, entry);
    }
    entry.rows.push(row);
  }
  return toGroupRows(
    [...grouped.values()].map((g) => ({
      company: g.company,
      role: g.role,
      verifiedOffers: g.rows.length,
      ctcs: latestOfferPerContributor(g.rows),
    })),
    k,
  );
}

export async function getTransparency(db: Db, k = 5) {
  await expireStaleOffers(db);
  const [groups, [offerTotal], [orgTotal], [blacklisted], [reports], [head]] = await Promise.all([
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
      .innerJoin(organizations, eq(offers.orgId, organizations.id))
      .where(verified)
      .orderBy(organizations.legalName, roleExpr, offers.orgId),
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
    byCompanyRole: summarizeOfferGroups(
      groups.map((r) => ({ ...r, groupKey: `${r.orgId}\0${r.role}` })),
      k,
    ),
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
      candidateId: offers.candidateId,
      ctcTotal: offers.ctcTotal,
      createdAt: offers.createdAt,
      id: offers.id,
    })
    .from(offers)
    .where(and(verified, inArray(roleExpr, roles)));
  const stats = summarizeOfferGroups(
    pool.map((p) => ({ ...p, groupKey: p.role, company: "" })),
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

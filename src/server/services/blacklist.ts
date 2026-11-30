import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { Db } from "../db/client";
import { appeals, blacklistEntries, fraudReports } from "../db/schema/fraud";
import { users } from "../db/schema/identity";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import { storeDocument } from "./document";
import type { Evidence } from "./fraud";
import { requireUuid } from "./ids";
import { getCompanyAdminOrgId } from "./membership";
import { notify } from "./notification";
import type { SessionUser } from "./session";

type SubjectType = (typeof blacklistEntries.$inferSelect)["subjectType"];
type Target = { type: SubjectType; id: string };

const isUniqueViolation = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some(
    (x) => (x as { code?: string } | undefined)?.code === "23505",
  );

/** Resolves the report's subject to a real org/user row; unknown => NOT_FOUND (Req 32.2). */
async function resolveTarget(
  db: Db,
  report: typeof fraudReports.$inferSelect,
  offerTarget?: SubjectType,
): Promise<Target> {
  const missing = new AppError("NOT_FOUND", "Blacklist target not found");
  let type: SubjectType;
  let id: string | null | undefined;
  if (report.subjectType === "OFFER") {
    if (!offerTarget) {
      throw new AppError("VALIDATION_ERROR", "target is required for OFFER reports", {
        fields: { target: "required" },
      });
    }
    const [o] = await db
      .select()
      .from(offers)
      .where(eq(offers.publicCode, report.subjectRef))
      .limit(1);
    if (!o) throw missing;
    type = offerTarget;
    id =
      offerTarget === "ORGANIZATION"
        ? o.orgId
        : offerTarget === "HR_USER"
          ? o.issuerUserId
          : o.candidateId;
  } else {
    type = report.subjectType;
    id = report.subjectRef;
  }
  if (!id) throw missing;
  id = requireUuid(id, "Blacklist target");
  const [row] =
    type === "ORGANIZATION"
      ? await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, id))
          .limit(1)
      : await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw missing;
  return { type, id };
}

async function subjectUserId(db: Db, t: Target): Promise<string | null> {
  if (t.type !== "ORGANIZATION") return t.id;
  const [o] = await db
    .select({ a: organizations.adminUserId })
    .from(organizations)
    .where(eq(organizations.id, t.id))
    .limit(1);
  return o?.a ?? null;
}

export async function createEntry(
  db: Db,
  actor: SessionUser,
  input: { reportId: string; reason: string; target?: SubjectType },
) {
  const [report] = await db
    .select()
    .from(fraudReports)
    .where(eq(fraudReports.id, requireUuid(input.reportId, "Report")))
    .limit(1);
  if (!report) throw new AppError("NOT_FOUND", "Report not found");
  if (report.status !== "SUBSTANTIATED") {
    throw new AppError("CONFLICT", "Only a substantiated report can lead to a blacklist entry");
  }
  const target = await resolveTarget(db, report, input.target);
  try {
    return await db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(blacklistEntries)
        .values({
          fraudReportId: report.id,
          subjectType: target.type,
          subjectId: target.id,
          reason: input.reason,
          createdBy: actor.id,
        })
        .returning();
      const userId = await subjectUserId(tx as unknown as Db, target);
      if (userId) {
        await notify(tx, {
          userId,
          type: "BLACKLIST_ENTRY_CREATED",
          title: "You have been added to the public blacklist",
          body: input.reason,
          link: "/appeals",
        });
      }
      await appendAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "BLACKLIST_ENTRY_CREATED",
        targetType: "BLACKLIST_ENTRY",
        targetId: entry.id,
        metadata: { subjectType: target.type, subjectId: target.id, fraudReportId: report.id },
      });
      return { id: entry.id, status: entry.status };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw new AppError(
        "CONFLICT",
        "This subject is already blacklisted or the report already has an entry",
      );
    }
    throw e;
  }
}

/** "Ravi Sharma" -> "R*** S***" (Req 34: user identities are masked). */
export const maskName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => `${[...w][0] ?? ""}***`)
    .join(" ");

export async function listPublic(db: Db, page: { limit: number; offset: number }) {
  const rows = await db
    .select({
      type: blacklistEntries.subjectType,
      status: blacklistEntries.status,
      createdAt: blacklistEntries.createdAt,
      category: fraudReports.category,
      orgName: organizations.legalName,
      userName: users.fullName,
    })
    .from(blacklistEntries)
    .innerJoin(fraudReports, eq(fraudReports.id, blacklistEntries.fraudReportId))
    .leftJoin(
      organizations,
      and(
        eq(blacklistEntries.subjectType, "ORGANIZATION"),
        eq(organizations.id, blacklistEntries.subjectId),
      ),
    )
    .leftJoin(
      users,
      and(
        inArray(blacklistEntries.subjectType, ["HR_USER", "CANDIDATE_USER"]),
        eq(users.id, blacklistEntries.subjectId),
      ),
    )
    .where(inArray(blacklistEntries.status, ["ACTIVE", "UNDER_APPEAL"]))
    .orderBy(desc(blacklistEntries.createdAt), desc(blacklistEntries.id))
    .limit(Math.min(page.limit, 50))
    .offset(page.offset);
  return rows.map((r) => ({
    targetType: r.type,
    name: r.type === "ORGANIZATION" ? (r.orgName ?? "") : maskName(r.userName ?? ""),
    category: r.category,
    listedAt: r.createdAt,
    status: r.status === "UNDER_APPEAL" ? "Under appeal" : "ACTIVE",
  }));
}

/** True only for the account entitled to appeal: the user, or an org's company admin. */
async function isSubject(
  db: Db,
  userId: string,
  e: { subjectType: SubjectType; subjectId: string },
) {
  if (e.subjectType === "ORGANIZATION")
    return (await getCompanyAdminOrgId(db, userId)) === e.subjectId;
  return e.subjectId === userId;
}

export async function fileAppeal(
  db: Db,
  actor: SessionUser,
  input: { blacklistEntryId: string; explanation: string },
  evidence: Evidence | null,
) {
  const [entry] = await db
    .select()
    .from(blacklistEntries)
    .where(eq(blacklistEntries.id, requireUuid(input.blacklistEntryId, "Blacklist entry")))
    .limit(1);
  // Same answer for a missing entry and one the caller is not party to: no id probing.
  if (!entry || !(await isSubject(db, actor.id, entry))) {
    throw new AppError("FORBIDDEN", "Only the blacklisted subject may appeal");
  }
  const conflict = new AppError("CONFLICT", "This entry has already been appealed");
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: appeals.id })
        .from(appeals)
        .where(eq(appeals.blacklistEntryId, entry.id))
        .limit(1);
      if (existing) throw conflict;
      const moved = await tx
        .update(blacklistEntries)
        .set({ status: "UNDER_APPEAL" })
        .where(and(eq(blacklistEntries.id, entry.id), eq(blacklistEntries.status, "ACTIVE")))
        .returning({ id: blacklistEntries.id });
      if (moved.length === 0)
        throw new AppError("CONFLICT", "Only an active entry can be appealed");
      const doc = evidence ? await storeDocument(tx, { ...evidence, kind: "EVIDENCE" }) : null;
      const [a] = await tx
        .insert(appeals)
        .values({
          blacklistEntryId: entry.id,
          filedBy: actor.id,
          explanation: input.explanation,
          evidenceDocumentId: doc?.id ?? null,
        })
        .returning({ id: appeals.id });
      await appendAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "APPEAL_FILED",
        targetType: "APPEAL",
        targetId: a.id,
        metadata: { blacklistEntryId: entry.id, hasEvidence: !!doc },
      });
      return { id: a.id, status: "OPEN" as const };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict;
    throw e;
  }
}

export async function resolveAppeal(
  db: Db,
  actor: SessionUser,
  appealId: string,
  outcome: "UPHELD" | "OVERTURNED",
  reason: string,
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ appeal: appeals, entry: blacklistEntries })
      .from(appeals)
      .innerJoin(blacklistEntries, eq(blacklistEntries.id, appeals.blacklistEntryId))
      .where(eq(appeals.id, requireUuid(appealId, "Appeal")))
      .limit(1);
    if (!row) throw new AppError("NOT_FOUND", "Appeal not found");
    // Separation of duties (Req 33.7): checked before state so the creator learns nothing more.
    if (row.entry.createdBy === actor.id) {
      throw new AppError("FORBIDDEN", "The admin who created the entry cannot resolve its appeal");
    }
    const done = await tx
      .update(appeals)
      .set({
        status: outcome,
        resolvedBy: actor.id,
        resolutionReason: reason,
        resolvedAt: new Date(),
      })
      .where(and(eq(appeals.id, row.appeal.id), eq(appeals.status, "OPEN")))
      .returning({ id: appeals.id });
    if (done.length === 0) throw new AppError("CONFLICT", "Appeal is already resolved");
    await tx
      .update(blacklistEntries)
      .set({ status: outcome === "UPHELD" ? "ACTIVE" : "OVERTURNED" })
      .where(eq(blacklistEntries.id, row.entry.id));
    await notify(tx, {
      userId: row.appeal.filedBy,
      type: "APPEAL_RESOLVED",
      title: `Your appeal was ${outcome === "UPHELD" ? "rejected (entry upheld)" : "accepted (entry overturned)"}`,
      body: reason,
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "APPEAL_RESOLVED",
      targetType: "APPEAL",
      targetId: row.appeal.id,
      metadata: { outcome, blacklistEntryId: row.entry.id },
    });
    return { id: row.appeal.id, status: outcome };
  });
}

/** Entries the caller may appeal (their own, or their org's) with appeal status and reasons (Req 33.8). */
export async function listMyAppeals(db: Db, userId: string) {
  const orgId = await getCompanyAdminOrgId(db, userId);
  const rows = await db
    .select({
      entryId: blacklistEntries.id,
      entryStatus: blacklistEntries.status,
      reason: blacklistEntries.reason,
      appealId: appeals.id,
      appealStatus: appeals.status,
      resolutionReason: appeals.resolutionReason,
    })
    .from(blacklistEntries)
    .leftJoin(appeals, eq(appeals.blacklistEntryId, blacklistEntries.id))
    .where(
      or(
        and(
          inArray(blacklistEntries.subjectType, ["HR_USER", "CANDIDATE_USER"]),
          eq(blacklistEntries.subjectId, userId),
        ),
        orgId
          ? and(
              eq(blacklistEntries.subjectType, "ORGANIZATION"),
              eq(blacklistEntries.subjectId, orgId),
            )
          : undefined,
      ),
    )
    .orderBy(desc(blacklistEntries.createdAt));
  return rows;
}

import { and, asc, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/client";
import { users } from "../db/schema/identity";
import { offerStatusHistory, offers } from "../db/schema/offers";
import { orgMemberships, organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import { assertNotBlacklisted } from "./blacklist-guard";
import { requireUuid } from "./ids";
import { getApprovedHrOrgId } from "./membership";
import { MAX_PAGE, notify } from "./notification";
import type { SessionUser } from "./session";

export type Compensation = {
  ctcTotal: number;
  ctcFixed: number;
  ctcVariable: number;
  roleTitle?: string;
};

const pending = (orgCond: ReturnType<typeof eq> | ReturnType<typeof isNull>) =>
  and(
    eq(offers.source, "UPLOADED"),
    eq(offers.verificationStatus, "PENDING_VERIFICATION"),
    orgCond,
  );

async function hrOrg(db: Db, actor: SessionUser): Promise<string> {
  const orgId = await getApprovedHrOrgId(db, actor.id);
  if (!orgId) throw new AppError("FORBIDDEN", "Approved HR membership required");
  await assertNotBlacklisted(db, { type: "USER", id: actor.id }); // Req 32.6
  await assertNotBlacklisted(db, { type: "ORG", id: orgId });
  return orgId;
}

function list(
  db: Db,
  orgCond: ReturnType<typeof eq> | ReturnType<typeof isNull>,
  page: { limit?: number; offset?: number },
) {
  return db
    .select({
      id: offers.id,
      publicCode: offers.publicCode,
      candidateName: users.fullName,
      candidateEmail: offers.candidateEmail,
      roleTitle: offers.roleTitle,
      ctcTotal: offers.ctcTotal,
      ctcFixed: offers.ctcFixed,
      ctcVariable: offers.ctcVariable,
      analysisReport: offers.analysisReport,
      riskSignals: offers.riskSignals,
      extractionMethod: offers.extractionMethod,
      documentId: offers.documentId,
      createdAt: offers.createdAt,
    })
    .from(offers)
    .leftJoin(users, eq(users.id, offers.candidateId))
    .where(pending(orgCond))
    .orderBy(asc(offers.createdAt), asc(offers.id))
    .limit(Math.min(Math.max(page.limit ?? 20, 1), MAX_PAGE))
    .offset(Math.max(page.offset ?? 0, 0));
}

export async function listHrQueue(
  db: Db,
  actor: SessionUser,
  page: { limit?: number; offset?: number } = {},
) {
  return list(db, eq(offers.orgId, await hrOrg(db, actor)), page);
}

/** Unrouted uploads only (admin queue, 18.6). */
export const listAdminQueue = (db: Db, page: { limit?: number; offset?: number } = {}) =>
  list(db, isNull(offers.orgId), page);

/** Loads a pending upload the actor may act on; anything else (other org, wrong id) is NOT_FOUND. */
async function loadPending(db: Db, actor: SessionUser, id: string) {
  requireUuid(id, "Upload");
  const scope = actor.role === "PLATFORM_ADMIN" ? undefined : await hrOrg(db, actor);
  const [row] = await db
    .select()
    .from(offers)
    .where(
      and(
        eq(offers.id, id),
        eq(offers.source, "UPLOADED"),
        scope ? eq(offers.orgId, scope) : undefined,
      ),
    );
  if (!row) throw new AppError("NOT_FOUND", "Upload not found");
  if (row.verificationStatus !== "PENDING_VERIFICATION") {
    throw new AppError("CONFLICT", "Upload is no longer pending verification");
  }
  return row;
}

async function decide(
  db: Db,
  actor: SessionUser,
  row: typeof offers.$inferSelect,
  status: "VERIFIED" | "REJECTED",
  set: Partial<typeof offers.$inferInsert>,
  note: string,
) {
  await db.transaction(async (tx) => {
    // Status guard in the WHERE makes concurrent reviewers race safely: the loser sees 0 rows.
    const done = await tx
      .update(offers)
      .set({ ...set, verificationStatus: status, reviewedBy: actor.id, reviewedAt: new Date() })
      .where(and(eq(offers.id, row.id), eq(offers.verificationStatus, "PENDING_VERIFICATION")))
      .returning({ id: offers.id });
    if (!done.length) throw new AppError("CONFLICT", "Upload is no longer pending verification");
    await tx.insert(offerStatusHistory).values({
      offerId: row.id,
      previousStatus: "PENDING_VERIFICATION",
      newStatus: status,
      actorUserId: actor.id,
      note,
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: status === "VERIFIED" ? "UPLOAD_VERIFIED" : "UPLOAD_REJECTED",
      targetType: "OFFER",
      targetId: row.id,
      metadata: { orgId: row.orgId },
    });
    if (row.candidateId) {
      await notify(tx, {
        userId: row.candidateId,
        type: status === "VERIFIED" ? "UPLOAD_VERIFIED" : "UPLOAD_REJECTED",
        title:
          status === "VERIFIED"
            ? "Your uploaded offer was verified"
            : "Your uploaded offer was rejected",
        body: status === "REJECTED" ? note : undefined,
        link: `/candidate/offers/${row.id}`,
      });
    }
  });
}

/** Only the approved HR of the routed organization; a platform admin cannot verify (18.4). */
export async function verifyUpload(db: Db, actor: SessionUser, id: string, c: Compensation) {
  if (actor.role !== "HR") throw new AppError("FORBIDDEN", "Not permitted");
  const row = await loadPending(db, actor, id);
  const { ctcTotal: t, ctcFixed: f, ctcVariable: v } = c;
  if (
    ![t, f, v].every(Number.isSafeInteger) ||
    t <= 0 ||
    f <= 0 ||
    v < 0 ||
    f + v > t ||
    t > 2_147_483_647
  ) {
    throw new AppError("VALIDATION_ERROR", "Invalid compensation", {
      fields: { ctcTotal: "Fixed must be positive and Fixed plus Variable must not exceed Total" },
    });
  }
  await decide(
    db,
    actor,
    row,
    "VERIFIED",
    { ctcTotal: t, ctcFixed: f, ctcVariable: v, ...(c.roleTitle && { roleTitle: c.roleTitle }) },
    "Verified by organization HR",
  );
}

export async function rejectUpload(db: Db, actor: SessionUser, id: string, reason: string) {
  const row = await loadPending(db, actor, id);
  await decide(db, actor, row, "REJECTED", { rejectionReason: reason }, reason);
}

export async function reassignUpload(db: Db, actor: SessionUser, id: string, orgId: string) {
  requireUuid(id, "Upload");
  const [org] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.id, orgId), eq(organizations.status, "VERIFIED")));
  if (!org) throw new AppError("VALIDATION_ERROR", "Target must be a verified organization");
  const row = await loadPending(db, actor, id);
  await db.transaction(async (tx) => {
    await tx.update(offers).set({ orgId }).where(eq(offers.id, row.id));
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "UPLOAD_REASSIGNED",
      targetType: "OFFER",
      targetId: row.id,
      metadata: { from: row.orgId, to: orgId },
    });
    const hr = await tx
      .select({ userId: orgMemberships.userId })
      .from(orgMemberships)
      .where(and(eq(orgMemberships.orgId, orgId), eq(orgMemberships.status, "APPROVED")));
    for (const m of hr) {
      await notify(tx, {
        userId: m.userId,
        type: "REVIEW_REQUESTED",
        title: "An uploaded offer letter needs review",
        link: "/hr/review",
      });
    }
    if (row.candidateId) {
      await notify(tx, {
        userId: row.candidateId,
        type: "UPLOAD_ROUTED",
        title: "Your uploaded offer was sent to the issuing organization for review",
        link: `/candidate/offers/${row.id}`,
      });
    }
  });
}

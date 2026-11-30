import { createHash } from "node:crypto";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../db/client";
import { consentAccessLogs, consentGrants, consentRequests } from "../db/schema/consent";
import { users } from "../db/schema/identity";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { projectConsentFields, type ShareableField } from "../domain/consent";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import { assertNotBlacklisted } from "./blacklist-guard";
import { requireUuid } from "./ids";
import { getApprovedHrOrgId } from "./membership";
import { notify } from "./notification";
import type { SessionUser } from "./session";
import { expireStaleOffers } from "./offers";

const DAY_MS = 24 * 60 * 60 * 1000;
const ref = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 12);

const isUniqueViolation = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some(
    (x) => (x as { code?: string } | undefined)?.code === "23505",
  );

/** Approved HR of a VERIFIED, non-blacklisted org; returns the org id. */
async function requireHr(db: Db, actor: SessionUser): Promise<string> {
  if (actor.role !== "HR") throw new AppError("FORBIDDEN", "Not permitted");
  const orgId = await getApprovedHrOrgId(db, actor.id);
  if (!orgId) throw new AppError("FORBIDDEN", "An approved HR membership is required");
  await assertNotBlacklisted(db, { type: "USER", id: actor.id });
  await assertNotBlacklisted(db, { type: "ORG", id: orgId });
  return orgId;
}

function requireCandidate(actor: SessionUser): void {
  if (actor.role !== "CANDIDATE") throw new AppError("FORBIDDEN", "Not permitted");
}

/** The candidate account for this email, only if one of the org's offers links to it (Related_Candidate). */
async function findRelatedCandidate(db: Db, orgId: string, email: string) {
  const [row] = await db
    .select({ id: users.id, fullName: users.fullName, discoverable: users.privacyDiscoverable })
    .from(users)
    .where(
      and(
        eq(users.role, "CANDIDATE"),
        sql`lower(${users.email}) = ${email.trim().toLowerCase()}`,
        sql`exists (select 1 from ${offers} where ${offers.candidateId} = ${users.id} and ${offers.orgId} = ${orgId})`,
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function checkOtherOffers(
  db: Db,
  actor: SessionUser,
  candidateEmail: string,
): Promise<{ candidateKnown: boolean; verifiedOtherOffers: number | null }> {
  const orgId = await requireHr(db, actor);
  await expireStaleOffers(db);
  const cand = await findRelatedCandidate(db, orgId, candidateEmail);
  // Unrelated and non-discoverable answer identically, so existence is not revealed.
  if (!cand || !cand.discoverable) {
    if (cand) await logAccess(db, actor, orgId, cand.id, null, "DENIED", []);
    return { candidateKnown: false, verifiedOtherOffers: null };
  }
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(offers)
    .where(
      and(
        eq(offers.candidateId, cand.id),
        eq(offers.verificationStatus, "VERIFIED"),
        inArray(offers.lifecycleStatus, ["OFFERED", "ACCEPTED"]),
        sql`${offers.orgId} is distinct from ${orgId}`,
      ),
    );
  await logAccess(db, actor, orgId, cand.id, null, "GRANTED", []);
  return { candidateKnown: true, verifiedOtherOffers: row.n };
}

function logAccess(
  db: Db,
  actor: SessionUser,
  orgId: string,
  candidateId: string,
  grantId: string | null,
  outcome: "GRANTED" | "DENIED",
  returnedFields: string[],
) {
  return db.insert(consentAccessLogs).values({
    hrUserId: actor.id,
    orgId,
    candidateId,
    consentGrantId: grantId,
    outcome,
    returnedFields,
  });
}

export async function createConsentRequest(
  db: Db,
  actor: SessionUser,
  input: {
    candidateEmail: string;
    fields: ShareableField[];
    purpose: string;
    expiresInDays: number;
  },
) {
  const orgId = await requireHr(db, actor);
  const cand = await findRelatedCandidate(db, orgId, input.candidateEmail);
  if (!cand) throw new AppError("NOT_FOUND", "Candidate not found");
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      // A PENDING row past its expiry is EXPIRED (25.6) and must not block a new request.
      await tx
        .update(consentRequests)
        .set({ status: "EXPIRED" })
        .where(
          and(
            eq(consentRequests.orgId, orgId),
            eq(consentRequests.candidateId, cand.id),
            eq(consentRequests.status, "PENDING"),
            sql`${consentRequests.expiresAt} <= ${now}`,
          ),
        );
      const [row] = await tx
        .insert(consentRequests)
        .values({
          hrUserId: actor.id,
          orgId,
          candidateId: cand.id,
          requestedFields: [...new Set(input.fields)],
          purpose: input.purpose,
          expiresAt: new Date(now.getTime() + input.expiresInDays * DAY_MS),
        })
        .returning();
      await notify(tx, {
        userId: cand.id,
        type: "CONSENT_REQUESTED",
        title: "An employer requested access to your offer details",
        body: input.purpose,
        link: "/candidate/consent",
      });
      await appendAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "CONSENT_REQUESTED",
        targetType: "CONSENT_REQUEST",
        targetId: row.id,
        metadata: { fields: row.requestedFields, expiresInDays: input.expiresInDays },
      });
      return { id: row.id, status: row.status, expiresAt: row.expiresAt };
    });
  } catch (e) {
    if (isUniqueViolation(e))
      throw new AppError("CONFLICT", "A consent request to this candidate is already pending");
    throw e;
  }
}

export async function listConsentRequests(db: Db, actor: SessionUser, now = new Date()) {
  const hr = alias(users, "hr");
  const cand = alias(users, "cand");
  const isHr = actor.role === "HR";
  if (!isHr) requireCandidate(actor);
  const rows = await db
    .select({
      id: consentRequests.id,
      orgName: organizations.legalName,
      hrName: hr.fullName,
      candidateName: cand.fullName,
      requestedFields: consentRequests.requestedFields,
      purpose: consentRequests.purpose,
      expiresAt: consentRequests.expiresAt,
      storedStatus: consentRequests.status,
      createdAt: consentRequests.createdAt,
      decidedAt: consentRequests.decidedAt,
      grantId: consentGrants.id,
      grantStatus: consentGrants.status,
      grantedFields: consentGrants.grantedFields,
      grantedOfferIds: consentGrants.grantedOfferIds,
      grantExpiresAt: consentGrants.expiresAt,
      grantRevokedAt: consentGrants.revokedAt,
    })
    .from(consentRequests)
    .innerJoin(organizations, eq(organizations.id, consentRequests.orgId))
    .innerJoin(hr, eq(hr.id, consentRequests.hrUserId))
    .innerJoin(cand, eq(cand.id, consentRequests.candidateId))
    .leftJoin(consentGrants, eq(consentGrants.consentRequestId, consentRequests.id))
    .where(eq(isHr ? consentRequests.hrUserId : consentRequests.candidateId, actor.id))
    .orderBy(desc(consentRequests.createdAt), desc(consentRequests.id))
    .limit(100);
  return rows.map((r) => ({
    id: r.id,
    orgName: r.orgName,
    hrName: r.hrName,
    ...(isHr && { candidateName: r.candidateName }),
    requestedFields: r.requestedFields,
    purpose: r.purpose,
    expiresAt: r.expiresAt,
    status:
      r.storedStatus === "PENDING" && r.expiresAt.getTime() <= now.getTime()
        ? "EXPIRED"
        : r.storedStatus,
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
    grant: r.grantId
      ? {
          id: r.grantId,
          status:
            r.grantStatus === "ACTIVE" && r.grantExpiresAt! <= now ? "EXPIRED" : r.grantStatus!,
          grantedFields: r.grantedFields!,
          // Offer ids are the candidate's own; HR only learns the fields.
          ...(!isHr && { grantedOfferIds: r.grantedOfferIds! }),
          expiresAt: r.grantExpiresAt!,
          revokedAt: r.grantRevokedAt,
        }
      : null,
  }));
}

export async function decideConsent(
  db: Db,
  actor: SessionUser,
  requestId: string,
  input: { decision: "APPROVE" | "DENY"; offerIds?: string[]; fields?: ShareableField[] },
) {
  requireCandidate(actor);
  const id = requireUuid(requestId, "Consent request");
  const now = new Date();
  return db.transaction(async (tx) => {
    const [req] = await tx
      .select()
      .from(consentRequests)
      .where(and(eq(consentRequests.id, id), eq(consentRequests.candidateId, actor.id)))
      .limit(1);
    if (!req) throw new AppError("NOT_FOUND", "Consent request not found");
    if (req.status !== "PENDING" || req.expiresAt <= now)
      throw new AppError("CONFLICT", "This consent request is no longer pending");

    let grantId: string | null = null;
    if (input.decision === "APPROVE") {
      const offerIds = [...new Set(input.offerIds ?? [])];
      const fields = [...new Set(input.fields ?? req.requestedFields)];
      if (!offerIds.length || !fields.length)
        throw new AppError("VALIDATION_ERROR", "Select at least one offer and one field");
      if (fields.some((f) => !req.requestedFields.includes(f)))
        throw new AppError("VALIDATION_ERROR", "A selected field was not requested");
      for (const o of offerIds) requireUuid(o, "Offer");
      const mine = await tx
        .select({ id: offers.id })
        .from(offers)
        .where(
          and(
            inArray(offers.id, offerIds),
            eq(offers.candidateId, actor.id),
            eq(offers.verificationStatus, "VERIFIED"),
          ),
        );
      if (mine.length !== offerIds.length)
        throw new AppError("VALIDATION_ERROR", "Only your VERIFIED offers can be shared");
      const [g] = await tx
        .insert(consentGrants)
        .values({
          consentRequestId: req.id,
          hrUserId: req.hrUserId,
          candidateId: actor.id,
          grantedFields: fields,
          grantedOfferIds: offerIds,
          expiresAt: req.expiresAt,
        })
        .returning({ id: consentGrants.id });
      grantId = g.id;
    }
    const status = input.decision === "APPROVE" ? "APPROVED" : "DENIED";
    const [done] = await tx
      .update(consentRequests)
      .set({ status, decidedAt: now })
      .where(and(eq(consentRequests.id, id), eq(consentRequests.status, "PENDING")))
      .returning({ id: consentRequests.id });
    if (!done) throw new AppError("CONFLICT", "This consent request is no longer pending");
    await notify(tx, {
      userId: req.hrUserId,
      type: status === "APPROVED" ? "CONSENT_APPROVED" : "CONSENT_DENIED",
      title: status === "APPROVED" ? "Consent approved" : "Consent denied",
      link: "/hr/consent",
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: status === "APPROVED" ? "CONSENT_APPROVED" : "CONSENT_DENIED",
      targetType: "CONSENT_REQUEST",
      targetId: id,
      metadata: { grantId },
    });
    return { id, status, grantId };
  });
}

export async function revokeGrant(db: Db, actor: SessionUser, grantId: string) {
  requireCandidate(actor);
  const id = requireUuid(grantId, "Consent grant");
  return db.transaction(async (tx) => {
    const [g] = await tx
      .select()
      .from(consentGrants)
      .where(and(eq(consentGrants.id, id), eq(consentGrants.candidateId, actor.id)))
      .limit(1);
    if (!g) throw new AppError("NOT_FOUND", "Consent grant not found");
    const [done] = await tx
      .update(consentGrants)
      .set({ status: "REVOKED", revokedAt: new Date() })
      .where(and(eq(consentGrants.id, id), eq(consentGrants.status, "ACTIVE")))
      .returning({ id: consentGrants.id });
    if (!done) throw new AppError("CONFLICT", "This consent grant is already revoked");
    await notify(tx, {
      userId: g.hrUserId,
      type: "CONSENT_REVOKED",
      title: "A candidate revoked your access",
      link: "/hr/consent",
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "CONSENT_REVOKED",
      targetType: "CONSENT_GRANT",
      targetId: id,
    });
    return { id, status: "REVOKED" as const };
  });
}

/** One query: this HR's grants, with offers joined only while the grant is active and unexpired (27.1). */
export async function readSharedOffers(db: Db, actor: SessionUser, now = new Date()) {
  await expireStaleOffers(db, now);
  const orgId = await requireHr(db, actor);
  const active = and(eq(consentGrants.status, "ACTIVE"), gt(consentGrants.expiresAt, now));
  const rows = await db
    .select({
      grantId: consentGrants.id,
      candidateId: consentGrants.candidateId,
      candidateName: users.fullName,
      grantedFields: consentGrants.grantedFields,
      grantedOfferIds: consentGrants.grantedOfferIds,
      status: consentGrants.status,
      expiresAt: consentGrants.expiresAt,
      offerId: offers.id,
      company: organizations.legalName,
      role: offers.roleTitle,
      ctc: offers.ctcTotal,
      fixed: offers.ctcFixed,
      variable: offers.ctcVariable,
      lifecycle: offers.lifecycleStatus,
      verification: offers.verificationStatus,
    })
    .from(consentGrants)
    .innerJoin(consentRequests, eq(consentRequests.id, consentGrants.consentRequestId))
    .innerJoin(users, eq(users.id, consentGrants.candidateId))
    .leftJoin(
      offers,
      and(
        active,
        eq(offers.candidateId, consentGrants.candidateId),
        eq(offers.verificationStatus, "VERIFIED"),
        sql`${offers.id} = any(${consentGrants.grantedOfferIds})`,
      ),
    )
    .leftJoin(organizations, eq(organizations.id, offers.orgId))
    .where(and(eq(consentGrants.hrUserId, actor.id), eq(consentRequests.orgId, orgId)))
    .orderBy(desc(consentGrants.createdAt), desc(consentGrants.id))
    .limit(200);

  const byGrant = new Map<
    string,
    { head: (typeof rows)[number]; items: Record<string, unknown>[] }
  >();
  for (const r of rows) {
    const g = byGrant.get(r.grantId) ?? { head: r, items: [] };
    byGrant.set(r.grantId, g);
    if (!r.offerId) continue;
    const projected = projectConsentFields(
      {
        grantedFields: r.grantedFields,
        grantedOfferIds: r.grantedOfferIds,
        status: r.status,
        expiresAt: r.expiresAt,
      },
      {
        id: r.offerId,
        company: r.company,
        role: r.role,
        ctc: r.ctc,
        fixed: r.fixed,
        variable: r.variable,
        lifecycle_status: r.lifecycle,
        verification_status: r.verification,
      },
      now,
    );
    if (projected !== "FORBIDDEN") g.items.push({ offerRef: ref(r.offerId), fields: projected });
  }

  const served = [...byGrant.values()].filter((g) => g.items.length > 0);
  if (served.length === 0) {
    // Own statement (not a surrounding transaction), so the throw below cannot erase the DENIED row.
    const latest = byGrant.values().next().value;
    if (latest) {
      await logAccess(db, actor, orgId, latest.head.candidateId, latest.head.grantId, "DENIED", []);
    }
    throw new AppError("FORBIDDEN", "No active consent grant");
  }
  for (const g of served) {
    const names = [...new Set(g.items.flatMap((i) => Object.keys(i.fields as object)))];
    await logAccess(db, actor, orgId, g.head.candidateId, g.head.grantId, "GRANTED", names);
  }
  return {
    shared: served.map((g) => ({
      grantRef: ref(g.head.grantId),
      candidateName: g.head.candidateName,
      expiresAt: g.head.expiresAt,
      offers: g.items,
    })),
  };
}

export async function listAccessLog(
  db: Db,
  actor: SessionUser,
  page: { limit?: number; offset?: number } = {},
) {
  requireCandidate(actor);
  return db
    .select({
      id: consentAccessLogs.id,
      orgName: organizations.legalName,
      hrName: users.fullName,
      outcome: consentAccessLogs.outcome,
      returnedFields: consentAccessLogs.returnedFields,
      createdAt: consentAccessLogs.createdAt,
    })
    .from(consentAccessLogs)
    .innerJoin(organizations, eq(organizations.id, consentAccessLogs.orgId))
    .innerJoin(users, eq(users.id, consentAccessLogs.hrUserId))
    .where(eq(consentAccessLogs.candidateId, actor.id))
    .orderBy(desc(consentAccessLogs.createdAt), desc(consentAccessLogs.id))
    .limit(Math.min(Math.max(page.limit ?? 20, 1), 50))
    .offset(Math.max(page.offset ?? 0, 0));
}

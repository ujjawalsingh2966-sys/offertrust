import { createHash } from "node:crypto";
import { and, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client";
import { documents } from "../db/schema/documents";
import { signingKeys } from "../db/schema/signing-keys";
import { users } from "../db/schema/identity";
import { offerStatusHistory, offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { generateOfficialLetter } from "../integrations/letter-pdf";
import { generateOfferCode } from "../domain/offer-code";
import { normalizedRole, termsFingerprint } from "../domain/fingerprint";
import { nextLifecycleStatus, type LifecycleStatus } from "../domain/lifecycle";
import { env } from "../env";
import { AppError } from "../http/errors";
import { signVersioned } from "../security/signing";
import { registerSigningKey } from "./signing-keys";
import { appendAudit } from "./audit";
import { storeDocument } from "./document";
import { assertNotBlacklisted } from "./blacklist-guard";
import { getApprovedHrOrgId, getCompanyAdminOrgId } from "./membership";
import { notify } from "./notification";
import type { SessionUser } from "./session";

export type IssueInput = {
  candidateEmail: string;
  candidateName: string;
  roleTitle: string;
  ctcTotal: number;
  ctcFixed: number;
  ctcVariable: number;
  joiningDate: string;
  validUntil: string;
  workLocation?: string;
};

const IST_OFFSET_MS = 330 * 60_000;
/** Calendar date in India (13.1, 9.5). */
export const istDate = (now: Date) =>
  new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

const NOT_FOUND = () => new AppError("NOT_FOUND", "Offer not found");

function dbCode(e: unknown): string | undefined {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.code ?? x?.cause?.code;
}

export async function issueOffer(
  db: Db,
  actor: SessionUser,
  input: IssueInput,
  now: Date = new Date(),
): Promise<{ id: string; publicCode: string }> {
  const orgId = await getApprovedHrOrgId(db, actor.id);
  if (!orgId) throw new AppError("FORBIDDEN", "Not an approved HR user of a verified organization");
  const issueDate = istDate(now);
  const fields: Record<string, string> = {};
  if (input.joiningDate < issueDate) fields.joiningDate = "Must not be earlier than the issue date";
  if (input.validUntil < issueDate) fields.validUntil = "Must not be earlier than the issue date";
  if (Object.keys(fields).length) {
    throw new AppError("VALIDATION_ERROR", "Invalid request", { fields });
  }
  const signingKey = env.SIGNING_PRIVATE_KEY;
  if (!signingKey) throw new Error("SIGNING_PRIVATE_KEY is not configured");

  const email = input.candidateEmail.trim().toLowerCase();
  try {
    return await db.transaction(async (tx) => {
      await assertNotBlacklisted(tx, { type: "ORG", id: orgId });
      await assertNotBlacklisted(tx, { type: "USER", id: actor.id });
      const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId));

      const fingerprint = termsFingerprint({
        orgId,
        candidateEmail: email,
        role: input.roleTitle,
        ctc: input.ctcTotal,
        joiningDate: input.joiningDate,
      });
      const [dup] = await tx
        .select({ code: offers.publicCode })
        .from(offers)
        .where(and(eq(offers.orgId, orgId), eq(offers.termsFingerprint, fingerprint)))
        .limit(1);
      if (dup) {
        throw new AppError("CONFLICT", "An identical offer already exists", {
          existingOfferCode: dup.code,
        });
      }

      let code = generateOfferCode(now.getUTCFullYear());
      for (let i = 0; i < 5; i++) {
        const [taken] = await tx
          .select({ id: offers.id })
          .from(offers)
          .where(eq(offers.publicCode, code))
          .limit(1);
        if (!taken) break;
        code = generateOfferCode(now.getUTCFullYear());
      }

      const pdf = await generateOfficialLetter({
        offerCode: code,
        organizationName: org.legalName,
        organizationDomain: org.emailDomain,
        hrName: actor.fullName,
        hrEmail: actor.email,
        candidateName: input.candidateName,
        candidateEmail: email,
        roleTitle: input.roleTitle,
        ctcTotal: input.ctcTotal,
        ctcFixed: input.ctcFixed,
        ctcVariable: input.ctcVariable,
        joiningDate: input.joiningDate,
        validUntil: input.validUntil,
        workLocation: input.workLocation,
        issueDate,
        verifyUrl: `${env.APP_URL.replace(/\/$/, "")}/verify?code=${code}`,
      });
      const doc = await storeDocument(tx, {
        bytes: pdf,
        mime: "application/pdf",
        kind: "OFFER_LETTER",
      });
      const letterHash = createHash("sha256").update(pdf).digest("hex");
      const key = await registerSigningKey(tx, signingKey);
      const signature = signVersioned(
        { offerCode: code, letterHash, organizationId: orgId, issueDate },
        signingKey,
        key.id,
      );

      const [candidate] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "CANDIDATE"), sql`lower(${users.email}) = ${email}`))
        .limit(1);

      const [offer] = await tx
        .insert(offers)
        .values({
          publicCode: code,
          orgId,
          candidateId: candidate?.id ?? null,
          candidateEmail: email,
          roleTitle: input.roleTitle.trim(),
          normalizedRole: normalizedRole(input.roleTitle),
          ctcTotal: input.ctcTotal,
          ctcFixed: input.ctcFixed,
          ctcVariable: input.ctcVariable,
          joiningDate: input.joiningDate,
          validUntil: input.validUntil,
          workLocation: input.workLocation ?? null,
          lifecycleStatus: "OFFERED",
          verificationStatus: "VERIFIED",
          source: "ISSUED",
          createdAt: now,
          issuerUserId: actor.id,
          termsFingerprint: fingerprint,
          documentId: doc.id,
          letterHash,
          signature,
          signingKeyId: key.id,
          signatureVersion: 2,
        })
        .returning({ id: offers.id });
      await tx.insert(offerStatusHistory).values({
        offerId: offer.id,
        previousStatus: null,
        newStatus: "OFFERED",
        actorUserId: actor.id,
      });
      await appendAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "OFFER_ISSUED",
        targetType: "OFFER",
        targetId: offer.id,
        metadata: { publicCode: code, orgId, signingKeyId: key.id, signatureVersion: 2 },
      });
      if (candidate) {
        await notify(tx, {
          userId: candidate.id,
          type: "OFFER_ISSUED",
          title: `New offer from ${org.legalName}`,
          body: `${input.roleTitle.trim()} (${code})`,
          link: `/offers/${offer.id}`,
        });
      }
      return { id: offer.id, publicCode: code };
    });
  } catch (e) {
    if (dbCode(e) === "23505") throw new AppError("CONFLICT", "An identical offer already exists");
    throw e;
  }
}

/** Marks OFFERED offers past their valid-until (IST) as EXPIRED (13.1-13.3). Returns the count. */
export async function expireStaleOffers(db: Db, now: Date = new Date()): Promise<number> {
  const stale = and(
    eq(offers.lifecycleStatus, "OFFERED"),
    inArray(offers.verificationStatus, ["VERIFIED", "PENDING_VERIFICATION"]),
    lt(offers.validUntil, istDate(now)),
  );
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: offers.id, prev: offers.verificationStatus })
      .from(offers)
      .where(stale);
    if (!rows.length) return 0;
    const done = await tx
      .update(offers)
      .set({ verificationStatus: "EXPIRED" })
      .where(
        and(
          stale,
          inArray(
            offers.id,
            rows.map((r) => r.id),
          ),
        ),
      )
      .returning({ id: offers.id });
    const prev = new Map(rows.map((r) => [r.id, r.prev]));
    for (const { id } of done) {
      await tx.insert(offerStatusHistory).values({
        offerId: id,
        previousStatus: prev.get(id) ?? null,
        newStatus: "EXPIRED",
        note: "Offer validity date passed",
      });
      await appendAudit(tx, {
        actorRole: "SYSTEM",
        action: "OFFER_EXPIRED",
        targetType: "OFFER",
        targetId: id,
      });
    }
    return done.length;
  });
}

type Scope =
  { kind: "ALL" } | { kind: "ORG"; orgId: string } | { kind: "CANDIDATE"; userId: string };

async function scopeOf(db: Db, actor: SessionUser): Promise<Scope | null> {
  switch (actor.role) {
    case "PLATFORM_ADMIN":
      return { kind: "ALL" };
    case "CANDIDATE":
      return { kind: "CANDIDATE", userId: actor.id };
    case "HR":
    case "COMPANY_ADMIN": {
      const orgId =
        actor.role === "HR"
          ? await getApprovedHrOrgId(db, actor.id)
          : await getCompanyAdminOrgId(db, actor.id);
      return orgId ? { kind: "ORG", orgId } : null;
    }
    default:
      return null;
  }
}

function scopeWhere(scope: Scope | null): SQL | undefined {
  if (!scope) return sql`false`;
  if (scope.kind === "ORG") return eq(offers.orgId, scope.orgId);
  if (scope.kind === "CANDIDATE") return eq(offers.candidateId, scope.userId);
  return undefined;
}

const listColumns = {
  id: offers.id,
  publicCode: offers.publicCode,
  company: organizations.legalName,
  candidateEmail: offers.candidateEmail,
  roleTitle: offers.roleTitle,
  ctcTotal: offers.ctcTotal,
  ctcFixed: offers.ctcFixed,
  ctcVariable: offers.ctcVariable,
  joiningDate: offers.joiningDate,
  validUntil: offers.validUntil,
  lifecycleStatus: offers.lifecycleStatus,
  verificationStatus: offers.verificationStatus,
  source: offers.source,
  createdAt: offers.createdAt,
};

export async function listOffers(
  db: Db,
  actor: SessionUser,
  q: {
    limit: number;
    offset: number;
    lifecycleStatus?: LifecycleStatus;
    verificationStatus?: (typeof offers.verificationStatus.enumValues)[number];
  },
  now: Date = new Date(),
) {
  await expireStaleOffers(db, now);
  const scope = await scopeOf(db, actor);
  const where = and(
    scopeWhere(scope),
    q.lifecycleStatus && eq(offers.lifecycleStatus, q.lifecycleStatus),
    q.verificationStatus && eq(offers.verificationStatus, q.verificationStatus),
  );
  return db
    .select(listColumns)
    .from(offers)
    .leftJoin(organizations, eq(organizations.id, offers.orgId))
    .where(where)
    .orderBy(desc(offers.createdAt), desc(offers.id))
    .limit(Math.min(Math.max(q.limit, 1), 50))
    .offset(Math.max(q.offset, 0));
}

export async function getOffer(db: Db, actor: SessionUser, id: string, now: Date = new Date()) {
  await expireStaleOffers(db, now);
  const scope = await scopeOf(db, actor);
  const [row] = await db
    .select({
      ...listColumns,
      signingKeyId: offers.signingKeyId,
      signingKeyStatus: signingKeys.status,
      workLocation: offers.workLocation,
      analysisReport: offers.analysisReport,
      riskSignals: offers.riskSignals,
      extractionMethod: offers.extractionMethod,
      extractionModel: offers.extractionModel,
      rejectionReason: offers.rejectionReason,
      documentId: offers.documentId,
    })
    .from(offers)
    .leftJoin(organizations, eq(organizations.id, offers.orgId))
    .leftJoin(signingKeys, eq(signingKeys.id, offers.signingKeyId))
    .where(and(eq(offers.id, id), scopeWhere(scope)));
  if (!row) throw NOT_FOUND();
  const history = await db
    .select({
      previousStatus: offerStatusHistory.previousStatus,
      newStatus: offerStatusHistory.newStatus,
      note: offerStatusHistory.note,
      createdAt: offerStatusHistory.createdAt,
    })
    .from(offerStatusHistory)
    .where(eq(offerStatusHistory.offerId, id))
    .orderBy(offerStatusHistory.createdAt, offerStatusHistory.id);
  return { ...row, history };
}

export async function changeOfferStatus(
  db: Db,
  actor: SessionUser,
  id: string,
  requested: LifecycleStatus,
  note?: string,
  now: Date = new Date(),
): Promise<{ id: string; lifecycleStatus: LifecycleStatus }> {
  await expireStaleOffers(db, now);
  return db.transaction(async (tx) => {
    const [offer] = await tx.select().from(offers).where(eq(offers.id, id));
    if (!offer) throw NOT_FOUND();
    let side: "CANDIDATE" | "HR";
    let counterpart: string | null;
    if (actor.role === "CANDIDATE" && offer.candidateId === actor.id) {
      side = "CANDIDATE";
      counterpart = offer.issuerUserId;
    } else if (
      actor.role === "HR" &&
      offer.orgId &&
      offer.orgId === (await getApprovedHrOrgId(tx as unknown as Db, actor.id))
    ) {
      side = "HR";
      counterpart = offer.candidateId;
    } else {
      throw NOT_FOUND();
    }
    if (offer.verificationStatus === "REJECTED" || offer.verificationStatus === "EXPIRED") {
      throw new AppError("CONFLICT", `A ${offer.verificationStatus} offer cannot change status`);
    }
    const next = nextLifecycleStatus(offer.lifecycleStatus, side, requested);
    if (!next) throw new AppError("CONFLICT", "This status change is not permitted");
    // Compare-and-set on the source status: of two concurrent requests only one updates a row (12.6).
    const updated = await tx
      .update(offers)
      .set({ lifecycleStatus: next })
      .where(and(eq(offers.id, id), eq(offers.lifecycleStatus, offer.lifecycleStatus)))
      .returning({ id: offers.id });
    if (!updated.length) throw new AppError("CONFLICT", "The offer status changed; try again");
    await tx.insert(offerStatusHistory).values({
      offerId: id,
      previousStatus: offer.lifecycleStatus,
      newStatus: next,
      actorUserId: actor.id,
      note: note ?? null,
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "OFFER_STATUS_CHANGED",
      targetType: "OFFER",
      targetId: id,
      metadata: { from: offer.lifecycleStatus, to: next },
    });
    if (counterpart) {
      await notify(tx, {
        userId: counterpart,
        type: "OFFER_STATUS_CHANGED",
        title: `Offer ${offer.publicCode} is now ${next}`,
        link: `/offers/${id}`,
      });
    }
    return { id, lifecycleStatus: next };
  });
}

/** Who may download a stored document (Req 45, 14.5): anything else must be answered with 404. */
export async function canReadDocument(db: Db, actor: SessionUser, documentId: string) {
  const [doc] = await db
    .select({ kind: documents.kind })
    .from(documents)
    .where(eq(documents.id, documentId));
  if (!doc) return false;
  if (doc.kind === "EVIDENCE") return actor.role === "PLATFORM_ADMIN";
  const [offer] = await db
    .select({
      orgId: offers.orgId,
      candidateId: offers.candidateId,
      verificationStatus: offers.verificationStatus,
    })
    .from(offers)
    .where(eq(offers.documentId, documentId))
    .limit(1);
  if (!offer) return false;
  if (actor.role === "CANDIDATE") return offer.candidateId === actor.id;
  if (actor.role === "PLATFORM_ADMIN") return offer.verificationStatus === "PENDING_VERIFICATION";
  const scope = await scopeOf(db, actor);
  return scope?.kind === "ORG" && scope.orgId === offer.orgId;
}

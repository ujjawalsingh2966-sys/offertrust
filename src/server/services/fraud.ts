import { and, desc, eq, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/client";
import { fraudReports, investigationNotes } from "../db/schema/fraud";
import { users } from "../db/schema/identity";
import { offers } from "../db/schema/offers";
import { organizations } from "../db/schema/organizations";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import { storeDocument } from "./document";
import { requireUuid } from "./ids";
import { notify } from "./notification";
import type { SessionUser } from "./session";

export const MAX_EVIDENCE_BYTES = 2_097_152;
const MAGIC: Array<{ mime: string; bytes: number[] }> = [
  { mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

export type Evidence = { bytes: Uint8Array; mime: string };

/** Size first (413), then magic bytes (400); the declared Content-Type is never trusted. */
export function validateEvidence(bytes: Uint8Array): Evidence {
  if (bytes.byteLength > MAX_EVIDENCE_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", "Evidence file exceeds 2 MB");
  }
  const hit = MAGIC.find((m) => m.bytes.every((b, i) => bytes[i] === b));
  if (!hit) throw new AppError("VALIDATION_ERROR", "Evidence must be a PDF, PNG or JPEG file");
  return { bytes, mime: hit.mime };
}

/** Accepts JSON or multipart (fields + optional `evidence` file); `schema` must be strict. */
export async function readBodyWithEvidence<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<{ body: z.output<S>; evidence: Evidence | null }> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_EVIDENCE_BYTES + 64 * 1024) {
    throw new AppError("PAYLOAD_TOO_LARGE", "Request body too large");
  }
  if (!(request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      throw new AppError("VALIDATION_ERROR", "Request body is not valid JSON");
    }
    return { body: schema.parse(json), evidence: null };
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Invalid form data");
  }
  const fields: Record<string, unknown> = {};
  let file: File | null = null;
  for (const [k, v] of form.entries()) {
    if (k === "evidence" && typeof v !== "string") file = v;
    else fields[k] = v;
  }
  const body = schema.parse(fields);
  const evidence =
    file && file.size > 0 ? validateEvidence(new Uint8Array(await file.arrayBuffer())) : null;
  return { body, evidence };
}

export type ReportInput = {
  subjectType: "OFFER" | "ORGANIZATION" | "HR_USER" | "CANDIDATE_USER";
  subjectRef: string;
  category: (typeof fraudReports.$inferInsert)["category"];
  description: string;
};

// Postgres unique violation, possibly wrapped by the driver/ORM.
const isUniqueViolation = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some(
    (x) => (x as { code?: string } | undefined)?.code === "23505",
  );

async function assertSubjectReferable(db: Db, reporterId: string, i: ReportInput): Promise<void> {
  const missing = new AppError("NOT_FOUND", "Subject not found");
  if (i.subjectType === "OFFER") {
    const [o] = await db
      .select({ id: offers.id })
      .from(offers)
      .where(eq(offers.publicCode, i.subjectRef))
      .limit(1);
    if (!o) throw missing;
    return;
  }
  const id = requireUuid(i.subjectRef, "Subject");
  if (i.subjectType === "ORGANIZATION") {
    const [o] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.id, id), eq(organizations.status, "VERIFIED")))
      .limit(1);
    if (!o) throw missing;
    return;
  }
  // A user may only be reported through a shared Offer (Req 30.2).
  const roles =
    i.subjectType === "HR_USER" ? (["HR", "COMPANY_ADMIN"] as const) : (["CANDIDATE"] as const);
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(offers, or(eq(offers.candidateId, users.id), eq(offers.issuerUserId, users.id)))
    .where(
      and(
        eq(users.id, id),
        sql`${users.role} IN (${sql.join(
          roles.map((r) => sql`${r}`),
          sql`, `,
        )})`,
        or(eq(offers.candidateId, reporterId), eq(offers.issuerUserId, reporterId)),
      ),
    )
    .limit(1);
  if (!row) throw missing;
}

export async function createReport(
  db: Db,
  actor: SessionUser,
  input: ReportInput,
  evidence: Evidence | null,
) {
  await assertSubjectReferable(db, actor.id, input);
  try {
    return await db.transaction(async (tx) => {
      const [dup] = await tx
        .select({ id: fraudReports.id })
        .from(fraudReports)
        .where(
          and(
            eq(fraudReports.reporterId, actor.id),
            eq(fraudReports.subjectType, input.subjectType),
            eq(fraudReports.subjectRef, input.subjectRef),
            sql`${fraudReports.status} IN ('OPEN','UNDER_INVESTIGATION')`,
          ),
        )
        .limit(1);
      if (dup) throw new AppError("CONFLICT", "You already have an open report on this subject");
      const doc = evidence ? await storeDocument(tx, { ...evidence, kind: "EVIDENCE" }) : null;
      const [row] = await tx
        .insert(fraudReports)
        .values({ ...input, reporterId: actor.id, evidenceDocumentId: doc?.id ?? null })
        .returning();
      await appendAudit(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "FRAUD_REPORT_FILED",
        targetType: "FRAUD_REPORT",
        targetId: row.id,
        metadata: { subjectType: input.subjectType, category: input.category, hasEvidence: !!doc },
      });
      return { id: row.id, status: row.status };
    });
  } catch (e) {
    if (isUniqueViolation(e))
      throw new AppError("CONFLICT", "You already have an open report on this subject");
    throw e;
  }
}

export async function listMine(db: Db, userId: string) {
  return db
    .select({
      id: fraudReports.id,
      subjectType: fraudReports.subjectType,
      subjectRef: fraudReports.subjectRef,
      category: fraudReports.category,
      status: fraudReports.status,
      decisionReason: fraudReports.decisionReason,
      createdAt: fraudReports.createdAt,
    })
    .from(fraudReports)
    .where(eq(fraudReports.reporterId, userId))
    .orderBy(desc(fraudReports.createdAt))
    .limit(50);
}

export async function listAdmin(
  db: Db,
  q: { status?: (typeof fraudReports.$inferSelect)["status"]; limit: number; offset: number },
) {
  return db
    .select()
    .from(fraudReports)
    .where(q.status ? eq(fraudReports.status, q.status) : undefined)
    .orderBy(desc(fraudReports.createdAt), desc(fraudReports.id))
    .limit(Math.min(q.limit, 50))
    .offset(q.offset);
}

async function loadReport(tx: Db | Parameters<Parameters<Db["transaction"]>[0]>[0], id: string) {
  const [r] = await tx
    .select()
    .from(fraudReports)
    .where(eq(fraudReports.id, requireUuid(id, "Report")))
    .limit(1);
  if (!r) throw new AppError("NOT_FOUND", "Report not found");
  return r;
}

const notReporter = (r: { reporterId: string }, actor: SessionUser) => {
  if (r.reporterId === actor.id)
    throw new AppError("FORBIDDEN", "You cannot act on your own report");
};

export async function assignReport(db: Db, actor: SessionUser, id: string) {
  return db.transaction(async (tx) => {
    const r = await loadReport(tx, id);
    notReporter(r, actor);
    const rows = await tx
      .update(fraudReports)
      .set({ status: "UNDER_INVESTIGATION", assignedAdminId: actor.id })
      .where(and(eq(fraudReports.id, r.id), eq(fraudReports.status, "OPEN")))
      .returning({ id: fraudReports.id });
    if (rows.length === 0) throw new AppError("CONFLICT", "Report is not open");
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "FRAUD_REPORT_ASSIGNED",
      targetType: "FRAUD_REPORT",
      targetId: r.id,
    });
    return { id: r.id, status: "UNDER_INVESTIGATION" as const };
  });
}

export async function addNote(db: Db, actor: SessionUser, id: string, note: string) {
  return db.transaction(async (tx) => {
    const r = await loadReport(tx, id);
    notReporter(r, actor);
    if (r.status !== "UNDER_INVESTIGATION")
      throw new AppError("CONFLICT", "Report is not under investigation");
    if (r.assignedAdminId !== actor.id)
      throw new AppError("FORBIDDEN", "Only the assigned investigator may add notes");
    const [n] = await tx
      .insert(investigationNotes)
      .values({ fraudReportId: r.id, authorId: actor.id, note })
      .returning({ id: investigationNotes.id });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "FRAUD_NOTE_ADDED",
      targetType: "FRAUD_REPORT",
      targetId: r.id,
    });
    return { id: n.id };
  });
}

export async function decideReport(
  db: Db,
  actor: SessionUser,
  id: string,
  decision: "SUBSTANTIATED" | "DISMISSED",
  reason: string,
) {
  return db.transaction(async (tx) => {
    const r = await loadReport(tx, id);
    notReporter(r, actor);
    if (r.status !== "UNDER_INVESTIGATION")
      throw new AppError("CONFLICT", "Report is not under investigation");
    if (r.assignedAdminId !== actor.id)
      throw new AppError("FORBIDDEN", "Only the assigned investigator may decide");
    const rows = await tx
      .update(fraudReports)
      .set({ status: decision, decidedBy: actor.id, decisionReason: reason, decidedAt: new Date() })
      .where(and(eq(fraudReports.id, r.id), eq(fraudReports.status, "UNDER_INVESTIGATION")))
      .returning({ id: fraudReports.id });
    if (rows.length === 0) throw new AppError("CONFLICT", "Report is not under investigation");
    await notify(tx, {
      userId: r.reporterId,
      type: "FRAUD_REPORT_DECIDED",
      title: `Your fraud report was ${decision === "SUBSTANTIATED" ? "substantiated" : "dismissed"}`,
      body: reason,
    });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "FRAUD_REPORT_DECIDED",
      targetType: "FRAUD_REPORT",
      targetId: r.id,
      metadata: { decision },
    });
    return { id: r.id, status: decision };
  });
}

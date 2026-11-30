import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { institutions, sessions, users } from "../db/schema/identity";
import { AppError } from "../http/errors";
import { hashPassword, validatePasswordPolicy } from "../security/password";
import { appendAudit } from "./audit";
import { requireUuid } from "./ids";
import type { SessionUser, UserRole } from "./session";

export async function suspendUser(
  db: Db,
  actor: SessionUser,
  userId: string,
  reason: string,
): Promise<void> {
  requireUuid(userId, "User");
  // Req 6.3: self-suspension is FORBIDDEN.
  if (userId === actor.id) throw new AppError("FORBIDDEN", "You cannot suspend your own account");
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({ status: "SUSPENDED", suspendedReason: reason })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (rows.length === 0) throw new AppError("NOT_FOUND", "User not found");
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "USER_SUSPENDED",
      targetType: "user",
      targetId: userId,
      metadata: { reason },
    });
  });
}

export async function reactivateUser(db: Db, actor: SessionUser, userId: string): Promise<void> {
  requireUuid(userId, "User");
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({ status: "ACTIVE", suspendedReason: null })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (rows.length === 0) throw new AppError("NOT_FOUND", "User not found");
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "USER_REACTIVATED",
      targetType: "user",
      targetId: userId,
    });
  });
}

export async function createCoordinator(
  db: Db,
  actor: SessionUser,
  input: { fullName: string; email: string; password: string; institutionId: string },
): Promise<{ id: string }> {
  const policy = validatePasswordPolicy(input.password);
  if (policy) throw new AppError("VALIDATION_ERROR", policy, { fields: { password: policy } });
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    const [inst] = await tx
      .select({ id: institutions.id })
      .from(institutions)
      .where(eq(institutions.id, input.institutionId));
    if (!inst) throw new AppError("NOT_FOUND", "Institution not found");
    const [dup] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`);
    if (dup) throw new AppError("CONFLICT", "Email already registered");
    const [row] = await tx
      .insert(users)
      .values({
        role: "PLACEMENT_COORDINATOR",
        fullName: input.fullName.trim(),
        email,
        passwordHash,
        institutionId: inst.id,
      })
      .returning({ id: users.id });
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "COORDINATOR_CREATED",
      targetType: "user",
      targetId: row.id,
      metadata: { institutionId: inst.id },
    });
    return row;
  });
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export async function searchUsers(
  db: Db,
  f: { q?: string; role?: UserRole; limit?: number; offset?: number },
) {
  const limit = Math.min(Math.max(f.limit ?? 20, 1), 50);
  const q = f.q?.trim();
  const like = q ? `%${escapeLike(q)}%` : undefined;
  return db
    .select({
      id: users.id,
      role: users.role,
      fullName: users.fullName,
      email: users.email,
      status: users.status,
      institutionId: users.institutionId,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      and(
        f.role ? eq(users.role, f.role) : undefined,
        like ? or(ilike(users.email, like), ilike(users.fullName, like)) : undefined,
      ),
    )
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(limit)
    .offset(Math.max(f.offset ?? 0, 0));
}

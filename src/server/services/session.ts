import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client";
import { sessions, users } from "../db/schema/identity";
import type { userRoleEnum } from "../db/schema/enums";

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type SessionUser = {
  id: string;
  role: UserRole;
  fullName: string;
  email: string;
  institutionId: string | null;
  status: "ACTIVE" | "SUSPENDED";
};

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SESSION_COOKIE = "__Host-session";

/** `__Host-` requires Secure, which browsers reject over http://localhost, so dev uses a plain name. */
export const cookieName = (isProduction: boolean) => (isProduction ? SESSION_COOKIE : "session");

export const sessionCookieOptions = (expiresAt: Date) =>
  ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // plain http://localhost cannot store Secure cookies
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  }) as const;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(
  db: Db,
  userId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.insert(sessions).values({ userId, tokenHash: digest(token), expiresAt });
  return { token, expiresAt };
}

/** Null for unknown or expired tokens and for suspended users, so suspension takes effect immediately. */
export async function getSessionUser(
  db: Db,
  token: string,
  now = new Date(),
): Promise<SessionUser | null> {
  const [row] = await db
    .select({
      id: users.id,
      role: users.role,
      fullName: users.fullName,
      email: users.email,
      institutionId: users.institutionId,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, digest(token)), gt(sessions.expiresAt, now)));
  return row && row.status === "ACTIVE" ? row : null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, digest(token)));
}

export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

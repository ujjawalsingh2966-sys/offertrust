import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { dbReady, getDb } from "../db/client";
import { cookieName, getSessionUser, type SessionUser, type UserRole } from "../services/session";

/** The signed-in user for Server Components, or null. Never redirects. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(cookieName(process.env.NODE_ENV === "production"))?.value;
  if (!token) return null;
  await dbReady();
  return getSessionUser(getDb(), token);
}

/** Pure decision, split out so it can be unit tested without Next. */
export function authorize(user: SessionUser | null, roles: readonly UserRole[]) {
  if (!user) return "login" as const;
  return roles.includes(user.role) ? ("ok" as const) : ("forbidden" as const);
}

/** Server Component guard: sends visitors to /login and other roles to /forbidden. */
export async function requireRole(roles: readonly UserRole[]): Promise<SessionUser> {
  const user = await getCurrentUser();
  const verdict = authorize(user, roles);
  if (verdict === "login") redirect("/login");
  if (verdict === "forbidden") redirect("/forbidden");
  return user as SessionUser;
}

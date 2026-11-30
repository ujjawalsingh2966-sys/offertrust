import { and, desc, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { notifications } from "../db/schema/notifications";
import { AppError } from "../http/errors";
import { requireUuid } from "./ids";

export type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
};

export const MAX_PAGE = 50;

/** Pass the caller's `tx` so the notification commits or rolls back with the business write. */
export async function notify(tx: Tx | Db, n: NotificationInput): Promise<void> {
  const { userId, type, ...payload } = n;
  await tx.insert(notifications).values({ userId, type, payload });
}

export async function listNotifications(
  db: Db,
  userId: string,
  page: { limit?: number; offset?: number } = {},
) {
  const limit = Math.min(Math.max(page.limit ?? 20, 1), MAX_PAGE);
  const offset = Math.max(page.offset ?? 0, 0);
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit)
    .offset(offset);
}

export async function unreadCount(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  return row?.n ?? 0;
}

/** Owner-only: another user's id is indistinguishable from a missing one. */
export async function markRead(db: Db, userId: string, id: string): Promise<void> {
  requireUuid(id, "Notification");
  const rows = await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning({ id: notifications.id });
  if (rows.length === 0) throw new AppError("NOT_FOUND", "Notification not found");
}

export async function markAllRead(db: Db, userId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
}

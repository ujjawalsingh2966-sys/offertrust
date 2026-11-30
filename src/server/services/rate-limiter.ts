import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { rateLimits } from "../db/schema/infra";
import { RATE_LIMITS } from "../domain/rate-limit";
import type { RateLimitPolicyName } from "../http/deps";

// shortcut: expired window rows are never purged, add a cron DELETE when the table grows large.

function windowOf(policy: RateLimitPolicyName, now: Date) {
  const { limit, windowSeconds } = RATE_LIMITS[policy];
  const windowMs = windowSeconds * 1000;
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  return {
    limit,
    start,
    retryAfterSeconds: Math.max(1, Math.ceil((start.getTime() + windowMs - now.getTime()) / 1000)),
  };
}

/** Atomic fixed-window counter: one upsert-increment, denied when the returned count exceeds the limit. */
export async function rateLimit(
  db: Db,
  key: string,
  policy: RateLimitPolicyName,
  now = new Date(),
): Promise<{ allow: boolean; retryAfterSeconds?: number }> {
  const { limit, start, retryAfterSeconds } = windowOf(policy, now);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  return row.count <= limit ? { allow: true } : { allow: false, retryAfterSeconds };
}

/** Read-only: limited when the current window already holds `limit` or more hits (no increment). */
export async function isRateLimited(
  db: Db,
  key: string,
  policy: RateLimitPolicyName,
  now = new Date(),
): Promise<{ limited: boolean; retryAfterSeconds?: number }> {
  const { limit, start, retryAfterSeconds } = windowOf(policy, now);
  const [row] = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(and(eq(rateLimits.key, key), eq(rateLimits.windowStart, start)));
  return (row?.count ?? 0) < limit ? { limited: false } : { limited: true, retryAfterSeconds };
}

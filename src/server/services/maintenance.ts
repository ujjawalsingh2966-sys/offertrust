import { lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { sessions } from "../db/schema/identity";
import { extractionCache, rateLimits } from "../db/schema/infra";
import { appendAudit } from "./audit";
import { EXTRACTION_CACHE_TTL_MS } from "./extraction-cache";
import { expireStaleOffers } from "./offers";

export async function runMaintenance(db: Db, now = new Date()) {
  const expiredOffers = await expireStaleOffers(db, now);
  return db.transaction(async (tx) => {
    // Keep every active rate-limit window (the longest policy is 24 hours).
    const oldCounters = await tx
      .delete(rateLimits)
      .where(lt(rateLimits.windowStart, new Date(now.getTime() - 2 * EXTRACTION_CACHE_TTL_MS)))
      .returning({ key: rateLimits.key });
    const oldSessions = await tx
      .delete(sessions)
      .where(lt(sessions.expiresAt, now))
      .returning({ id: sessions.id });
    const oldExtractions = await tx
      .delete(extractionCache)
      .where(lt(extractionCache.createdAt, new Date(now.getTime() - EXTRACTION_CACHE_TTL_MS)))
      .returning({ key: extractionCache.key });
    const result = {
      expiredOffers,
      deletedRateCounters: oldCounters.length,
      deletedSessions: oldSessions.length,
      deletedExtractions: oldExtractions.length,
    };
    await appendAudit(tx, {
      actorRole: "SYSTEM",
      action: "MAINTENANCE_COMPLETED",
      targetType: "system",
      metadata: result,
    });
    return result;
  });
}

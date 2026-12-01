import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client";
import { extractionCache } from "../db/schema/infra";
import {
  DEFAULT_GEMINI_MODEL,
  extractWithGemini,
  extractionSchema,
  type GeminiDeps,
  type ExtractionOutcome,
} from "../integrations/gemini-extractor";

export const EXTRACTION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Revalidate cached advisory fields; cached content can never carry an offer status. */
export async function extractWithCache(
  db: Db,
  bytes: Uint8Array,
  hash: string,
  deps: GeminiDeps,
  now = new Date(),
): Promise<ExtractionOutcome | null> {
  if (!deps.apiKey) return null;
  const key = `${createHash("sha256").update(hash).digest("hex")}:${deps.model || DEFAULT_GEMINI_MODEL}:v1`;
  const [cached] = await db
    .select()
    .from(extractionCache)
    .where(
      and(
        eq(extractionCache.key, key),
        gt(extractionCache.createdAt, new Date(now.getTime() - EXTRACTION_CACHE_TTL_MS)),
      ),
    );
  if (cached) {
    const parsed = extractionSchema.safeParse(cached.result);
    if (parsed.success)
      return {
        method: "GEMINI",
        cacheHit: true,
        extraction: parsed.data,
        advisoryFlags: parsed.data.aiFlags ?? [],
      };
  }
  const result = await extractWithGemini(bytes, deps);
  if (!result) return null;
  await db
    .insert(extractionCache)
    .values({ key, result: result.extraction, createdAt: now })
    .onConflictDoUpdate({
      target: extractionCache.key,
      set: { result: result.extraction, createdAt: now },
    });
  return { ...result, cacheHit: false };
}

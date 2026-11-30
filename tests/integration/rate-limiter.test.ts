import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RATE_LIMITS } from "../../src/server/domain/rate-limit";
import { rateLimit } from "../../src/server/services/rate-limiter";
import { createTestDb } from "../helpers/test-db";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());

const { limit, windowSeconds } = RATE_LIMITS.loginIp;
const T0 = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000);

describe("rateLimit", () => {
  it("allows up to the limit then denies with Retry-After; keys are independent", async () => {
    const now = new Date(T0.getTime() + 60_000);
    for (let i = 0; i < limit; i++)
      expect((await rateLimit(t.db, "a", "loginIp", now)).allow).toBe(true);
    const denied = await rateLimit(t.db, "a", "loginIp", now);
    expect(denied).toEqual({ allow: false, retryAfterSeconds: windowSeconds - 60 });
    expect((await rateLimit(t.db, "b", "loginIp", now)).allow).toBe(true);
  });

  it("starts a fresh window after rollover", async () => {
    const next = new Date(T0.getTime() + windowSeconds * 1000);
    expect((await rateLimit(t.db, "a", "loginIp", next)).allow).toBe(true);
  });

  it("never admits more than the limit under concurrency", async () => {
    const now = new Date(T0.getTime() + 5_000);
    const results = await Promise.all(
      Array.from({ length: limit + 5 }, () => rateLimit(t.db, "c", "loginIp", now)),
    );
    expect(results.filter((r) => r.allow)).toHaveLength(limit);
  });
});

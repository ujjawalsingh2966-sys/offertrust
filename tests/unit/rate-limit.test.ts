import { describe, expect, it } from "vitest";
import {
  decideRateLimit,
  RATE_LIMITS,
  type RateLimitCounter,
} from "../../src/server/domain/rate-limit";

const T0 = new Date("2025-01-01T00:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

describe("decideRateLimit", () => {
  it("starts a window when no counter exists", () => {
    expect(decideRateLimit(null, T0, 3, 60)).toEqual({
      allow: true,
      nextCount: 1,
      windowStart: T0,
    });
  });

  it("allows exactly `limit` requests then denies", () => {
    let counter: RateLimitCounter | null = null;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const d = decideRateLimit(counter, at(i * 1000), 3, 60);
      results.push(d.allow);
      counter = { count: d.nextCount, windowStart: d.windowStart };
    }
    expect(results).toEqual([true, true, true, false]);
    expect(counter?.count).toBe(3);
  });

  it("returns Retry-After as ceil of remaining seconds", () => {
    const full = { count: 3, windowStart: T0 };
    expect(decideRateLimit(full, at(1000), 3, 60).retryAfterSeconds).toBe(59);
    expect(decideRateLimit(full, at(1001), 3, 60).retryAfterSeconds).toBe(59);
    expect(decideRateLimit(full, at(59_999), 3, 60).retryAfterSeconds).toBe(1);
    expect(
      decideRateLimit({ count: 2, windowStart: T0 }, at(1000), 3, 60).retryAfterSeconds,
    ).toBeUndefined();
  });

  it("rolls over at exactly windowStart + window", () => {
    const full = { count: 3, windowStart: T0 };
    expect(decideRateLimit(full, at(59_999), 3, 60).allow).toBe(false);
    expect(decideRateLimit(full, at(60_000), 3, 60)).toEqual({
      allow: true,
      nextCount: 1,
      windowStart: at(60_000),
    });
  });

  it("resets on a future-dated counter instead of locking out", () => {
    expect(decideRateLimit({ count: 99, windowStart: at(5000) }, T0, 3, 60).allow).toBe(true);
  });

  it("denies everything when limit is 0", () => {
    expect(decideRateLimit(null, T0, 0, 60)).toMatchObject({ allow: false, retryAfterSeconds: 60 });
  });

  // Property 13 (seeded random sweep; fast-check is not installed). Validates: Requirements 44.2, 44.5
  it("never allows more than `limit` requests per window, for any arrival order", () => {
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed % n;
    };
    for (let run = 0; run < 300; run++) {
      const limit = 1 + rnd(20);
      const windowSeconds = 1 + rnd(3600);
      const times = Array.from({ length: rnd(200) }, () => rnd(7_200_000)).sort((a, b) => a - b);
      let counter: RateLimitCounter | null = null;
      const allowedPerWindow = new Map<number, number>();
      for (const t of times) {
        const d = decideRateLimit(counter, at(t), limit, windowSeconds);
        counter = { count: d.nextCount, windowStart: d.windowStart };
        expect(d.nextCount).toBeLessThanOrEqual(limit);
        if (d.allow) {
          const key = d.windowStart.getTime();
          allowedPerWindow.set(key, (allowedPerWindow.get(key) ?? 0) + 1);
        } else {
          expect(d.retryAfterSeconds).toBeGreaterThanOrEqual(1);
          expect(d.retryAfterSeconds).toBeLessThanOrEqual(windowSeconds);
        }
      }
      for (const n of allowedPerWindow.values()) expect(n).toBeLessThanOrEqual(limit);
    }
  });
});

describe("RATE_LIMITS", () => {
  it("matches the requirement numbers", () => {
    expect(RATE_LIMITS.loginIp).toEqual({ limit: 10, windowSeconds: 900 });
    expect(RATE_LIMITS.loginEmailFailures).toEqual({ limit: 5, windowSeconds: 900 });
    expect(RATE_LIMITS.registerIp).toEqual({ limit: 5, windowSeconds: 3600 });
    expect(RATE_LIMITS.upload).toEqual({ limit: 10, windowSeconds: 3600 });
    expect(RATE_LIMITS.publicVerifyIp).toEqual({ limit: 30, windowSeconds: 600 });
    expect(RATE_LIMITS.consentRequest).toEqual({ limit: 20, windowSeconds: 86400 });
    expect(RATE_LIMITS.fraudReport).toEqual({ limit: 5, windowSeconds: 86400 });
  });
});

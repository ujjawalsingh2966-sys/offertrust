import type { RATE_LIMITS } from "../domain/rate-limit";
import { getDb, type Db } from "../db/client";
import { rateLimit as rateLimitDb } from "../services/rate-limiter";
import { getSessionUser, type SessionUser } from "../services/session";

export type RateLimitPolicyName = keyof typeof RATE_LIMITS;

export type RateLimiter = (
  key: string,
  policy: RateLimitPolicyName,
) => Promise<{ allow: boolean; retryAfterSeconds?: number }>;

export type Deps = {
  db: Db;
  getSessionUser: (token: string) => Promise<SessionUser | null>;
  rateLimit: RateLimiter;
  /** Origin of APP_URL, compared with the Origin header of state-changing requests. */
  appOrigin: () => string;
};

let overrides: Partial<Deps> = {};

/** Test hook: replaces the given dependencies until `resetTestDeps()`. */
export function setTestDeps(partial: Partial<Deps>): void {
  overrides = { ...overrides, ...partial };
}

export function resetTestDeps(): void {
  overrides = {};
}

// Only the test environment skips limiting; every other environment uses the database limiter.
const defaultRateLimit: RateLimiter = async (key, policy) =>
  process.env.NODE_ENV === "test"
    ? { allow: true }
    : rateLimitDb(overrides.db ?? getDb(), key, policy);

const defaultAppOrigin = () => {
  const url = process.env.APP_URL;
  if (!url) throw new Error("APP_URL is not set");
  return new URL(url).origin;
};

/** Resolved per call; `db` is lazy so pure tests never open a connection. */
export function getDeps(): Deps {
  const o = overrides;
  return {
    get db() {
      return o.db ?? getDb();
    },
    getSessionUser: o.getSessionUser ?? ((token) => getSessionUser(o.db ?? getDb(), token)),
    rateLimit: o.rateLimit ?? defaultRateLimit,
    appOrigin: o.appOrigin ?? defaultAppOrigin,
  };
}

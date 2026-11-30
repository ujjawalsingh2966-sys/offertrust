// Fixed-window rate-limit decision (Requirement 44). Pure: the caller persists nextCount/windowStart.

export type RateLimitCounter = { count: number; windowStart: Date };

export type RateLimitDecision = {
  allow: boolean;
  nextCount: number;
  windowStart: Date;
  /** Present only when denied: whole seconds until the window resets (>= 1). */
  retryAfterSeconds?: number;
};

export function decideRateLimit(
  counter: RateLimitCounter | null,
  now: Date,
  limit: number,
  windowSeconds: number,
): RateLimitDecision {
  const windowMs = windowSeconds * 1000;
  // A missing, expired or future-dated (clock skew) counter starts a fresh window at `now`.
  const elapsed = counter ? now.getTime() - counter.windowStart.getTime() : windowMs;
  if (!counter || elapsed >= windowMs || elapsed < 0) {
    return limit > 0
      ? { allow: true, nextCount: 1, windowStart: now }
      : { allow: false, nextCount: 0, windowStart: now, retryAfterSeconds: windowSeconds };
  }
  if (counter.count < limit) {
    return { allow: true, nextCount: counter.count + 1, windowStart: counter.windowStart };
  }
  return {
    allow: false,
    nextCount: counter.count,
    windowStart: counter.windowStart,
    retryAfterSeconds: Math.max(1, Math.ceil((windowMs - elapsed) / 1000)),
  };
}

export type RateLimitPolicy = { limit: number; windowSeconds: number };

/** Policies from Requirements 15.9, 19.9, 25.5, 30.8, 44.2-44.3. Keys are prefixed by the caller (e.g. `login:ip:<ip>`). */
export const RATE_LIMITS = {
  verificationResend: { limit: 3, windowSeconds: 15 * 60 },
  loginIp: { limit: 10, windowSeconds: 15 * 60 },
  loginEmailFailures: { limit: 5, windowSeconds: 15 * 60 },
  registerIp: { limit: 5, windowSeconds: 60 * 60 },
  upload: { limit: 10, windowSeconds: 60 * 60 },
  publicVerifyIp: { limit: 30, windowSeconds: 10 * 60 },
  consentRequest: { limit: 20, windowSeconds: 24 * 60 * 60 },
  fraudReport: { limit: 5, windowSeconds: 24 * 60 * 60 },
  dnsCheck: { limit: 10, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitPolicy>;

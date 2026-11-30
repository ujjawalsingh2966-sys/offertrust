import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { rateLimit } from "../../src/server/services/rate-limiter";
import { call, ORIGIN } from "../helpers/http";
import { createTestDb } from "../helpers/test-db";
import { POST as login } from "../../src/app/api/auth/login/route";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
beforeEach(() => {
  resetTestDeps();
  setTestDeps({
    db: t.db,
    appOrigin: () => ORIGIN,
    rateLimit: (key, policy) => rateLimit(t.db, key, policy),
  });
});

it("the 11th login attempt from one IP in the window is 429 with Retry-After", async () => {
  const attempt = (i: number) =>
    call(
      login,
      "POST",
      "/api/auth/login",
      { email: `u${i}@example.com`, password: "whatever" },
      {
        "x-forwarded-for": "203.0.113.9",
      },
    );
  for (let i = 0; i < 10; i++) expect((await attempt(i)).status).toBe(401);
  const res = await attempt(10);
  expect(res.status).toBe(429);
  expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  expect((await res.json()).error.code).toBe("RATE_LIMITED");
}, 60_000);

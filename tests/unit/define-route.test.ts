import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineRoute, jsonOk, MAX_JSON_BYTES } from "../../src/server/http/define-route";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { AppError } from "../../src/server/http/errors";
import { cookieName } from "../../src/server/services/session";

const ORIGIN = "http://localhost:3000";
const cookie = `${cookieName(false)}=tok`;
const user = (role: string) => ({ id: "u1", role }) as never;

function req(
  init: { method?: string; origin?: string | null; cookie?: boolean; body?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.cookie !== false) headers.cookie = cookie;
  return new Request("http://localhost:3000/api/x?a=1", {
    method: init.method ?? "POST",
    headers,
    body: init.body,
  });
}

const ok = async () => jsonOk({ fine: true });
const bodySchema = z.strictObject({ name: z.string() });

beforeEach(() => {
  setTestDeps({
    appOrigin: () => ORIGIN,
    getSessionUser: async (t) => (t === "tok" ? user("HR") : null),
    rateLimit: async () => ({ allow: true }),
  });
});
afterEach(() => {
  resetTestDeps();
  vi.restoreAllMocks();
});

async function errorOf(res: Response) {
  return ((await res.json()) as { error: { code: string; message: string } }).error;
}

describe("defineRoute", () => {
  it.each([null, "http://evil.example"])(
    "rejects POST with Origin %s as FORBIDDEN",
    async (origin) => {
      const res = await defineRoute({ roles: "ANY_AUTHENTICATED", handler: ok })(req({ origin }));
      expect(res.status).toBe(403);
      expect((await errorOf(res)).code).toBe("FORBIDDEN");
    },
  );

  it("does not require Origin on GET", async () => {
    const res = await defineRoute({ roles: "ANY_AUTHENTICATED", handler: ok })(
      req({ method: "GET", origin: null }),
    );
    expect(res.status).toBe(200);
  });

  it("returns 401 without a session cookie, and for an unknown token", async () => {
    const route = defineRoute({ roles: "ANY_AUTHENTICATED", handler: ok });
    expect((await route(req({ cookie: false }))).status).toBe(401);
    setTestDeps({ getSessionUser: async () => null });
    const res = await route(req());
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe("UNAUTHENTICATED");
  });

  it("returns 403 for a role outside the allowed list", async () => {
    const res = await defineRoute({ roles: ["PLATFORM_ADMIN"], handler: ok })(req());
    expect(res.status).toBe(403);
  });

  it("passes actor, parsed body, query and params to the handler", async () => {
    const route = defineRoute({
      roles: ["HR"],
      body: bodySchema,
      query: z.strictObject({ a: z.string() }),
      handler: async ({ actor, body, query, params }) =>
        jsonOk({ id: actor.id, body, query, params }),
    });
    const res = await route(req({ body: '{"name":"n"}' }), {
      params: Promise.resolve({ id: "7" }),
    });
    expect(await res.json()).toEqual({
      id: "u1",
      body: { name: "n" },
      query: { a: "1" },
      params: { id: "7" },
    });
  });

  it("rejects unknown body keys, unknown query keys and invalid JSON with 400", async () => {
    const route = defineRoute({
      roles: "PUBLIC",
      body: bodySchema,
      query: z.strictObject({}),
      handler: ok,
    });
    const unknownKey = await route(req({ body: '{"name":"n","role":"PLATFORM_ADMIN"}' }));
    expect(unknownKey.status).toBe(400);
    expect((await errorOf(unknownKey)).code).toBe("VALIDATION_ERROR");
    expect((await route(req({ body: "{nope" }))).status).toBe(400);
    expect((await route(req({ body: '{"name":"n"}' }))).status).toBe(400); // ?a=1 is an unknown query key
  });

  it("refuses non-strict object schemas at definition time", () => {
    expect(() =>
      defineRoute({ roles: "PUBLIC", body: z.object({ a: z.string() }), handler: ok }),
    ).toThrow(/strict/);
  });

  it("returns 413 for oversize bodies, declared or streamed", async () => {
    const route = defineRoute({ roles: "PUBLIC", body: bodySchema, handler: ok });
    const big = JSON.stringify({ name: "x".repeat(MAX_JSON_BYTES) });
    const res = await route(req({ body: big }));
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("returns 429 with Retry-After on rate-limit denial", async () => {
    setTestDeps({ rateLimit: async () => ({ allow: false, retryAfterSeconds: 42 }) });
    const res = await defineRoute({ roles: "PUBLIC", rateLimit: "upload", handler: ok })(req());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect((await errorOf(res)).code).toBe("RATE_LIMITED");
  });

  it("keys rate limits by user when authenticated and by IP otherwise", async () => {
    const rateLimit = vi.fn(async () => ({ allow: true }));
    setTestDeps({ rateLimit });
    await defineRoute({ roles: ["HR"], rateLimit: "upload", handler: ok })(req());
    await defineRoute({ roles: "PUBLIC", rateLimit: "publicVerifyIp", handler: ok })(
      new Request("http://localhost:3000/x", {
        headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      }),
    );
    expect(rateLimit.mock.calls).toEqual([
      ["upload:user:u1", "upload"],
      ["publicVerifyIp:ip:1.2.3.4", "publicVerifyIp"],
    ]);
  });

  it("maps AppError to its code, status and message", async () => {
    const route = defineRoute({
      roles: "PUBLIC",
      handler: async () => {
        throw new AppError("CONFLICT", "Already exists");
      },
    });
    const res = await route(req());
    expect(res.status).toBe(409);
    expect(await errorOf(res)).toEqual({ code: "CONFLICT", message: "Already exists" });
  });

  it("maps unexpected errors to a generic 500 without leaking details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const route = defineRoute({
      roles: "PUBLIC",
      handler: async () => {
        throw new Error(
          "Failed query: select * from users\nparams: hunter2\nprivate compensation: 9000000",
        );
      },
    });
    const res = await route(req());
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(text).not.toMatch(/select|hunter2|at .*\(|\.ts/);
    expect(JSON.parse(text).error.code).toBe("INTERNAL");
    expect(log.mock.calls.join()).not.toMatch(/hunter2|9000000|params:|select \*/);
  });

  it("serves PUBLIC routes without a session, and always sends Cache-Control: no-store", async () => {
    const getSessionUser = vi.fn();
    setTestDeps({ getSessionUser });
    const res = await defineRoute({ roles: "PUBLIC", handler: async () => new Response("x") })(
      req({ method: "GET", cookie: false }),
    );
    expect(res.status).toBe(200);
    expect(getSessionUser).not.toHaveBeenCalled();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const err = await defineRoute({ roles: ["HR"], handler: ok })(req({ cookie: false }));
    expect(err.headers.get("Cache-Control")).toBe("no-store");
  });
});

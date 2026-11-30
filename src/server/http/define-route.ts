import { randomUUID } from "node:crypto";
import { ZodError, type z } from "zod";
import type { RATE_LIMITS } from "../domain/rate-limit";
import { cookieName, type SessionUser, type UserRole } from "../services/session";
import { assertCronRequest } from "../security/cron";
import { getDeps, type Deps } from "./deps";
import { AppError, ERROR_STATUS } from "./errors";

export type RouteAuth = readonly UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED" | "CRON";
type Schema = z.ZodType;
type Params = Record<string, string | string[]>;

export const MAX_JSON_BYTES = 64 * 1024;
const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const NO_STORE = { "Cache-Control": "no-store" };

export type RouteContext<A extends RouteAuth, B, Q> = {
  actor: A extends "PUBLIC" | "CRON" ? SessionUser | null : SessionUser;
  body: B;
  query: Q;
  params: Params;
  deps: Deps;
  request: Request;
};

export function jsonOk(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

function errorResponse(
  code: keyof typeof ERROR_STATUS | "INTERNAL",
  message: string,
  extra: {
    details?: Record<string, unknown>;
    retryAfterSeconds?: number;
    correlationId?: string;
  } = {},
): Response {
  const status = code === "INTERNAL" ? 500 : ERROR_STATUS[code];
  const headers: Record<string, string> = { ...NO_STORE };
  if (code === "RATE_LIMITED") headers["Retry-After"] = String(extra.retryAfterSeconds ?? 60);
  const { details, correlationId } = extra;
  return Response.json(
    {
      error: {
        code,
        message,
        ...(details && { details }),
        ...(correlationId && { correlationId }),
      },
    },
    { status, headers },
  );
}

function mapError(error: unknown, request: Request): Response {
  if (error instanceof AppError) {
    const retry = error.details?.retryAfterSeconds;
    return errorResponse(error.code, error.message, {
      details: error.details,
      retryAfterSeconds: typeof retry === "number" ? retry : undefined,
    });
  }
  if (error instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
    return errorResponse("VALIDATION_ERROR", "Invalid request", { details: { fields } });
  }
  const correlationId = randomUUID();
  // Only the error name and stack frames are logged: messages can embed SQL, tokens or document text.
  const frames =
    error instanceof Error
      ? error.stack
          ?.split("\n")
          .filter((line) => /^\s+at /.test(line))
          .slice(0, 5)
          .join("\n")
      : undefined;
  console.error(
    JSON.stringify({
      level: "error",
      correlationId,
      method: request.method,
      path: new URL(request.url).pathname,
      name: error instanceof Error ? error.name : typeof error,
      frames,
    }),
  );
  return errorResponse("INTERNAL", "Internal server error", { correlationId });
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim() || null;
  }
  return null;
}

async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length"));
  const tooLarge = () => new AppError("PAYLOAD_TOO_LARGE", "Request body too large");
  if (declared > MAX_JSON_BYTES) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError("VALIDATION_ERROR", "Request body is not valid JSON");
  }
}

// Mass-assignment guard (Requirement 42.4): object schemas must reject unknown keys.
function assertStrict(schema: Schema | undefined, what: string): void {
  const def = (
    schema as
      | { _zod?: { def?: { type?: string; catchall?: { _zod?: { def?: { type?: string } } } } } }
      | undefined
  )?._zod?.def;
  if (def?.type === "object" && def.catchall?._zod?.def?.type !== "never") {
    throw new Error(`defineRoute: ${what} schema must be strict (use z.strictObject)`);
  }
}

function parseQuery(request: Request): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of new URL(request.url).searchParams) {
    const prev = out[key];
    out[key] = prev === undefined ? value : [...(Array.isArray(prev) ? prev : [prev]), value];
  }
  return out;
}

export function defineRoute<
  A extends RouteAuth,
  B extends Schema | undefined = undefined,
  Q extends Schema | undefined = undefined,
>(config: {
  roles: A;
  body?: B;
  query?: Q;
  rateLimit?: keyof typeof RATE_LIMITS;
  handler: (
    ctx: RouteContext<
      A,
      B extends Schema ? z.output<B> : undefined,
      Q extends Schema ? z.output<Q> : undefined
    >,
  ) => Promise<Response>;
}): (request: Request, routeCtx?: { params?: Promise<Params> }) => Promise<Response> {
  assertStrict(config.body, "body");
  assertStrict(config.query, "query");

  return async (request, routeCtx) => {
    try {
      const deps = getDeps();

      // 1. Origin (Requirement 42.1-42.2): missing or different Origin is rejected before anything else.
      if (STATE_CHANGING.has(request.method.toUpperCase())) {
        if (request.headers.get("origin") !== deps.appOrigin()) {
          throw new AppError("FORBIDDEN", "Cross-origin request rejected");
        }
      }

      // 2. Session. Resolved before rate limiting so per-user limits (uploads, reports) can key on the user.
      let actor: SessionUser | null = null;
      if (config.roles === "CRON") assertCronRequest(request);
      if (config.roles !== "PUBLIC" && config.roles !== "CRON") {
        const token = readCookie(request, cookieName(process.env.NODE_ENV === "production"));
        actor = token ? await deps.getSessionUser(token) : null;
        if (!actor) throw new AppError("UNAUTHENTICATED", "Authentication required");
      }

      // 3. Rate limit.
      if (config.rateLimit) {
        const key = `${config.rateLimit}:${actor ? `user:${actor.id}` : `ip:${clientIp(request)}`}`;
        const decision = await deps.rateLimit(key, config.rateLimit);
        if (!decision.allow) {
          throw new AppError("RATE_LIMITED", "Too many requests", {
            retryAfterSeconds: decision.retryAfterSeconds ?? 60,
          });
        }
      }

      // 4. Role.
      if (
        actor &&
        Array.isArray(config.roles) &&
        !(config.roles as readonly string[]).includes(actor.role)
      ) {
        throw new AppError("FORBIDDEN", "Not permitted");
      }

      // 5. Strict parse.
      const body = config.body ? config.body.parse(await readJson(request)) : undefined;
      const query = config.query ? config.query.parse(parseQuery(request)) : undefined;
      const params = (await routeCtx?.params) ?? {};

      // 6. Handler.
      const response = await config.handler({ actor, body, query, params, deps, request } as never);
      try {
        response.headers.set("Cache-Control", "no-store");
        return response;
      } catch {
        // Headers of a fetched/redirect Response are immutable; copy it.
        const copy = new Response(response.body, response);
        copy.headers.set("Cache-Control", "no-store");
        return copy;
      }
    } catch (error) {
      // 7. Error mapping.
      return mapError(error, request);
    }
  };
}

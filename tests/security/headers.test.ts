import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";

const get = (path = "/") => proxy(new NextRequest(`http://localhost${path}`));
const nonceOf = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];

afterEach(() => vi.unstubAllEnvs());

describe("security headers (Req 46)", () => {
  it("sets the baseline headers and CSP directives in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const h = get().headers;
    const csp = h.get("content-security-policy")!;
    for (const d of [
      "default-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data: blob:",
    ]) {
      expect(csp).toContain(d);
    }
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'(;|$)/);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("unsafe-inline");
    const hsts = h.get("strict-transport-security")!;
    expect(Number(/max-age=(\d+)/.exec(hsts)![1])).toBeGreaterThanOrEqual(31536000);
    expect(hsts).toContain("includeSubDomains");
    expect(h.get("x-content-type-options")).toBe("nosniff");
    expect(h.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(h.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("uses a different nonce for every request and forwards it to the app", () => {
    const a = get();
    const b = get();
    const na = nonceOf(a.headers.get("content-security-policy")!);
    const nb = nonceOf(b.headers.get("content-security-policy")!);
    expect(na).toBeTruthy();
    expect(na).not.toBe(nb);
    // Next signals forwarded request headers with x-middleware-request-* on the response.
    expect(a.headers.get("x-middleware-request-x-nonce")).toBe(na);
  });

  it("allows unsafe-eval only outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(get().headers.get("content-security-policy")).toContain("'unsafe-eval'");
  });

  it("marks API responses no-store and leaves pages alone", () => {
    expect(get("/api/health").headers.get("cache-control")).toBe("no-store");
    expect(get("/").headers.get("cache-control")).toBeNull();
  });
});

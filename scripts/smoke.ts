// Usage: SMOKE_PASSWORD=... npm run smoke -- <baseUrl>   (Node 24 runs TypeScript directly; no dependencies.)
// Never prints passwords or cookies. Exits 1 if any check fails.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

export type Result = { name: string; ok: boolean; detail: string };

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** `name=value` pairs from Set-Cookie headers, joined for a Cookie request header. Attributes are dropped. */
export const cookieHeader = (setCookies: string[]) =>
  setCookies.map((c) => c.split(";")[0]).join("; ");

/** True if any object key (at any depth) contains one of the fragments, case-insensitively. */
export function hasKeyLike(value: unknown, fragments: string[]): boolean {
  if (Array.isArray(value)) return value.some((v) => hasKeyLike(v, fragments));
  if (value && typeof value === "object") {
    return Object.entries(value).some(
      ([k, v]) => fragments.some((f) => k.toLowerCase().includes(f)) || hasKeyLike(v, fragments),
    );
  }
  return false;
}

/** Names the security headers that are missing or wrong. HSTS is only required over https. */
export function headerProblems(h: Headers, https: boolean): string[] {
  const csp = h.get("content-security-policy") ?? "";
  const problems: string[] = [];
  if (!/script-src[^;]*'nonce-[A-Za-z0-9+/=]+'/.test(csp)) problems.push("CSP nonce");
  if (!/frame-ancestors 'none'/.test(csp)) problems.push("frame-ancestors none");
  if (https && !/max-age=\d+/.test(h.get("strict-transport-security") ?? "")) problems.push("HSTS");
  if (h.get("x-content-type-options") !== "nosniff") problems.push("nosniff");
  if (!h.get("referrer-policy")) problems.push("Referrer-Policy");
  if (!h.get("permissions-policy")) problems.push("Permissions-Policy");
  return problems;
}

export function formatTable(results: Result[]): string {
  const width = Math.max(...results.map((r) => r.name.length));
  return results
    .map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name.padEnd(width)}  ${r.detail}`)
    .join("\n");
}

async function run(base: string, password: string): Promise<Result[]> {
  const https = base.startsWith("https:");
  const results: Result[] = [];
  const check = async (name: string, fn: () => Promise<string>) => {
    try {
      results.push({ name, ok: true, detail: await fn() });
    } catch (e) {
      results.push({ name, ok: false, detail: e instanceof Error ? e.message : "failed" });
    }
  };
  const expect = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(msg);
  };
  const call = (path: string, init: RequestInit = {}, cookie?: string) =>
    fetch(base + path, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(60_000), // a cold Neon or serverless start can be slow
      headers: {
        ...(init.method === "POST" ? { "Content-Type": "application/json", Origin: base } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  const postJson = (
    path: string,
    body: unknown,
    cookie?: string,
    headers?: Record<string, string>,
  ) => call(path, { method: "POST", body: JSON.stringify(body), headers }, cookie);
  const login = async (email: string) => {
    const res = await postJson("/api/auth/login", { email, password });
    expect(res.status === 200, `login ${email} gave ${res.status}`);
    const cookie = cookieHeader(res.headers.getSetCookie());
    expect(cookie.includes("="), "login set no cookie");
    return cookie;
  };

  await check("health", async () => {
    const res = await call("/api/health");
    expect(res.status === 200, `status ${res.status}`);
    expect(((await res.json()) as { status?: string }).status === "ok", "status not ok");
    return "200 ok";
  });
  await check("security headers", async () => {
    const res = await call("/");
    const problems = headerProblems(res.headers, https);
    expect(problems.length === 0, `missing: ${problems.join(", ")}`);
    return https
      ? "CSP nonce, HSTS, nosniff, framing, referrer, permissions"
      : "all (HSTS skipped, http)";
  });
  await check("public key", async () => {
    const res = await call("/api/public-key");
    expect(res.status === 200, `status ${res.status}`);
    expect((await res.text()).includes("-----BEGIN PUBLIC KEY-----"), "not a PEM");
    return "PEM";
  });
  await check("public pages", async () => {
    for (const p of ["/verify", "/blacklist", "/transparency"]) {
      const res = await call(p);
      expect(res.status === 200, `${p} gave ${res.status}`);
    }
    return "/verify /blacklist /transparency 200";
  });
  const verify = async (sha256: string) => {
    const res = await postJson("/api/public/verify", { sha256 });
    expect(res.status === 200, `status ${res.status}`);
    const body = (await res.json()) as { status?: string };
    expect(!hasKeyLike(body, ["ctc", "email"]), "response leaks ctc/email keys");
    return body.status;
  };
  await check("verify genuine sample", async () => {
    const hash = sha256Hex(readFileSync(new URL("../fixtures/genuine.pdf", import.meta.url)));
    const status = await verify(hash);
    expect(status === "VERIFIED", `got ${status} (is the database seeded?)`);
    return "VERIFIED";
  });
  await check("verify unknown hash", async () => {
    const status = await verify(randomBytes(32).toString("hex"));
    expect(status === "NOT_REGISTERED", `got ${status}`);
    return "NOT_REGISTERED";
  });

  let candidate = "";
  await check("candidate login", async () => {
    candidate = await login("asha@students.example");
    return "cookie set";
  });
  await check("candidate lists offers", async () => {
    const res = await call("/api/offers", {}, candidate);
    expect(res.status === 200, `status ${res.status}`);
    const { offers } = (await res.json()) as { offers?: unknown[] };
    expect(Array.isArray(offers) && offers.length > 0, "no offers returned");
    return `${offers!.length} offers`;
  });
  await check("candidate blocked from admin", async () => {
    const res = await call("/api/admin/dashboard", {}, candidate);
    expect(res.status === 403, `status ${res.status}`);
    return "403";
  });
  await check("foreign Origin rejected", async () => {
    const res = await postJson("/api/auth/logout", {}, candidate, {
      Origin: "https://evil.example",
    });
    expect(res.status === 403, `status ${res.status}`);
    return "403";
  });
  await check("admin audit verify", async () => {
    const admin = await login("admin@offertrust.demo");
    const res = await postJson("/api/admin/audit/verify", {}, admin);
    expect(res.status === 200, `status ${res.status}`);
    expect(((await res.json()) as { ok?: boolean }).ok === true, "audit chain not ok");
    return "chain ok";
  });
  await check("transparency has no emails", async () => {
    const res = await call("/api/transparency");
    expect(res.status === 200, `status ${res.status}`);
    expect(!(await res.text()).includes("@"), "contains '@'");
    return "no '@'";
  });
  return results;
}

if (process.argv[1]?.endsWith("smoke.ts")) {
  const arg = process.argv[2];
  const password = process.env.SMOKE_PASSWORD;
  if (!arg || !password) {
    console.error("Usage: SMOKE_PASSWORD=... npm run smoke -- <baseUrl>");
    process.exit(2);
  }
  const base = new URL(arg).origin;
  const results = await run(base, password);
  console.log(`Smoke results for ${base}\n${formatTable(results)}`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

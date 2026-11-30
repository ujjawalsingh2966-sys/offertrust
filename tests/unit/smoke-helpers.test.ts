import { describe, expect, it } from "vitest";
import {
  cookieHeader,
  formatTable,
  hasKeyLike,
  headerProblems,
  sha256Hex,
} from "../../scripts/smoke";

const good = new Headers({
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'nonce-abc123=='; frame-ancestors 'none'",
  "strict-transport-security": "max-age=63072000",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=()",
});

describe("smoke helpers", () => {
  it("hashes bytes as lowercase sha256 hex", () => {
    expect(sha256Hex(new Uint8Array())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("keeps only name=value from Set-Cookie", () => {
    expect(cookieHeader(["a=1; Path=/; HttpOnly", "b=2; Secure"])).toBe("a=1; b=2");
  });

  it("finds forbidden keys at any depth", () => {
    expect(hasKeyLike({ a: [{ ctcTotal: 1 }] }, ["ctc", "email"])).toBe(true);
    expect(hasKeyLike({ status: "VERIFIED", issuer: { name: "x" } }, ["ctc", "email"])).toBe(false);
  });

  it("reports missing headers, and skips HSTS over http", () => {
    expect(headerProblems(good, true)).toEqual([]);
    expect(headerProblems(new Headers(), false)).not.toContain("HSTS");
    expect(headerProblems(new Headers(), true)).toContain("HSTS");
    expect(headerProblems(new Headers(), true)).toContain("CSP nonce");
  });

  it("formats PASS and FAIL rows", () => {
    const out = formatTable([
      { name: "a", ok: true, detail: "fine" },
      { name: "bbb", ok: false, detail: "bad" },
    ]);
    expect(out).toBe("PASS  a    fine\nFAIL  bbb  bad");
  });
});

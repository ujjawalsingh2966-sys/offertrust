import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  GENESIS_HASH,
  canonicalize,
  computeEventHash,
  verifyChain,
  type AuditEventFields,
  type StoredAuditEvent,
} from "../../src/server/domain/audit-chain";

const f = (action: string, metadata: Record<string, unknown> = {}): AuditEventFields => ({
  actorId: null,
  actorRole: null,
  action,
  targetType: "offer",
  targetId: "1",
  metadata,
});

function build(n: number): StoredAuditEvent[] {
  const out: StoredAuditEvent[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const fields = f(`a${i}`);
    const hash = computeEventHash(prev, fields);
    out.push({ seq: i, prevHash: prev, hash, fields });
    prev = hash;
  }
  return out;
}

describe("audit-chain", () => {
  it("genesis is 64 zeros", () => expect(GENESIS_HASH).toBe("0".repeat(64)));

  it("canonicalize sorts keys recursively", () => {
    expect(canonicalize(f("x", { b: 1, a: { d: 1, c: 2 } }))).toBe(
      canonicalize(f("x", { a: { c: 2, d: 1 }, b: 1 })),
    );
  });

  it("hash is deterministic and depends on prev hash and content", () => {
    const h = computeEventHash(GENESIS_HASH, f("x"));
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(computeEventHash(GENESIS_HASH, f("x"))).toBe(h);
    expect(computeEventHash("1".repeat(64), f("x"))).not.toBe(h);
    expect(computeEventHash(GENESIS_HASH, f("y"))).not.toBe(h);
  });

  it("verifies an intact chain, and an empty one", () => {
    const c = build(3);
    expect(verifyChain(c)).toEqual({ ok: true, count: 3, headHash: c[2]!.hash });
    expect(verifyChain([])).toEqual({ ok: true, count: 0, headHash: GENESIS_HASH });
  });

  it("reports the first broken seq for altered content, a removed row, or a wrong first link", () => {
    const altered = build(4);
    altered[1] = { ...altered[1]!, fields: f("evil") };
    expect(verifyChain(altered)).toEqual({ ok: false, brokenSeq: 2 });

    const removed = build(4).filter((e) => e.seq !== 2);
    expect(verifyChain(removed)).toEqual({ ok: false, brokenSeq: 3 });

    expect(verifyChain(build(3).slice(1))).toEqual({ ok: false, brokenSeq: 2 });
  });
});

it("property: modifying any event in an arbitrary chain identifies the first altered row", () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 40 }), fc.nat(), (length, pick) => {
      const chain = build(length);
      const index = pick % length;
      expect(verifyChain(chain)).toMatchObject({ ok: true, count: length });
      chain[index] = { ...chain[index]!, fields: f("modified-event") };
      expect(verifyChain(chain)).toEqual({ ok: false, brokenSeq: index + 1 });
    }),
    { numRuns: 200 },
  );
});

function reverseKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(reverseKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .reverse()
        .map(([k, x]) => [k, reverseKeys(x)]),
    );
  }
  return v;
}

// Property 11: canonical audit serialization round trip
it("property 11: nested JSON-safe metadata survives JSON round trip identically regardless of key insertion order", () => {
  const hex64 = fc
    .array(fc.constantFrom(..."0123456789abcdef"), { minLength: 64, maxLength: 64 })
    .map((chars) => chars.join(""));
  fc.assert(
    fc.property(
      hex64,
      fc.option(fc.uuid(), { nil: null }),
      fc.option(fc.string({ minLength: 1 }), { nil: null }),
      fc.string({ minLength: 1 }),
      fc.option(fc.string({ minLength: 1 }), { nil: null }),
      fc.option(fc.string(), { nil: null }),
      fc.dictionary(fc.string(), fc.jsonValue()),
      (prevHash, actorId, actorRole, action, targetType, targetId, metadata) => {
        const original: AuditEventFields = {
          actorId,
          actorRole,
          action,
          targetType,
          targetId,
          metadata,
        };
        const reordered: AuditEventFields = {
          metadata: reverseKeys(metadata) as Record<string, unknown>,
          targetId,
          targetType,
          action,
          actorRole,
          actorId,
        };
        const roundTripped: AuditEventFields = {
          ...original,
          metadata: JSON.parse(JSON.stringify(original.metadata)) as Record<string, unknown>,
        };
        const reorderedRoundTripped: AuditEventFields = {
          ...reordered,
          metadata: JSON.parse(JSON.stringify(reordered.metadata)) as Record<string, unknown>,
        };

        const canonical = canonicalize(original);
        const hash = computeEventHash(prevHash, original);

        expect(canonicalize(reordered)).toBe(canonical);
        expect(canonicalize(roundTripped)).toBe(canonical);
        expect(canonicalize(reorderedRoundTripped)).toBe(canonical);
        expect(computeEventHash(prevHash, reordered)).toBe(hash);
        expect(computeEventHash(prevHash, roundTripped)).toBe(hash);
        expect(computeEventHash(prevHash, reorderedRoundTripped)).toBe(hash);
      },
    ),
    { numRuns: 200 },
  );
});

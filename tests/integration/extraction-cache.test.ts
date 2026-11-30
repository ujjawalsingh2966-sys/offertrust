import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createTestDb } from "../helpers/test-db";
import {
  extractWithCache,
  EXTRACTION_CACHE_TTL_MS,
} from "../../src/server/services/extraction-cache";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
const fields = {
  companyName: "Cache Corp",
  roleTitle: "Engineer",
  ctc: 1000000,
  fixed: 800000,
  variable: 200000,
  joiningDate: "2035-01-01",
  issuerEmails: ["hr@cache.example"],
};
const bytes = new Uint8Array([37, 80, 68, 70]);
it("reuses successful validated extraction until its 24-hour boundary, then refreshes", async () => {
  const generate = vi.fn(async () => JSON.stringify(fields));
  const deps = { apiKey: "test-only-key", client: { generate }, model: "test-model" };
  const start = new Date("2035-01-01T00:00:00Z");
  expect((await extractWithCache(t.db, bytes, "a".repeat(64), deps, start))?.extraction).toEqual(
    fields,
  );
  await extractWithCache(
    t.db,
    bytes,
    "a".repeat(64),
    deps,
    new Date(start.getTime() + EXTRACTION_CACHE_TTL_MS - 1),
  );
  expect(generate).toHaveBeenCalledTimes(1);
  await extractWithCache(
    t.db,
    bytes,
    "a".repeat(64),
    deps,
    new Date(start.getTime() + EXTRACTION_CACHE_TTL_MS),
  );
  expect(generate).toHaveBeenCalledTimes(2);
  await extractWithCache(t.db, bytes, "a".repeat(64), { ...deps, model: "other-model" }, start);
  expect(generate).toHaveBeenCalledTimes(3);
});
it("never caches a failed or status-bearing AI response", async () => {
  const generate = vi.fn(async () => JSON.stringify({ ...fields, status: "VERIFIED" }));
  const deps = { apiKey: "test-only-key", client: { generate } };
  expect(await extractWithCache(t.db, bytes, "b".repeat(64), deps)).toBeNull();
  expect(await extractWithCache(t.db, bytes, "b".repeat(64), deps)).toBeNull();
  expect(generate).toHaveBeenCalledTimes(2);
  expect(await extractWithCache(t.db, bytes, "b".repeat(64), { client: { generate } })).toBeNull();
  expect(generate).toHaveBeenCalledTimes(2);
});

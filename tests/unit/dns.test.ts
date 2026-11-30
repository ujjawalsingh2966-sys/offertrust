import { afterEach, expect, it, vi } from "vitest";
import { checkDnsToken } from "../../src/server/integrations/dns";
afterEach(() => vi.useRealTimers());
it("matches the full TXT value including split DNS chunks", async () => {
  expect(
    await checkDnsToken("example.test", "proof", async () => [
      ["offertrust-", "verification=proof"],
    ]),
  ).toBe("FOUND");
  expect(
    await checkDnsToken("example.test", "proof", async () => [
      ["offertrust-verification=proof-extra"],
    ]),
  ).toBe("NOT_FOUND");
  expect(await checkDnsToken("example.test", "proof", async () => [["proof"]])).toBe("NOT_FOUND");
});
it("distinguishes a missing record from resolver errors", async () => {
  expect(
    await checkDnsToken("example.test", "proof", async () => {
      throw Object.assign(new Error("missing"), { code: "ENODATA" });
    }),
  ).toBe("NOT_FOUND");
  expect(
    await checkDnsToken("example.test", "proof", async () => {
      throw new Error("private resolver details");
    }),
  ).toBe("ERROR");
});
it("bounds a DNS lookup to five seconds", async () => {
  vi.useFakeTimers();
  const pending = checkDnsToken("example.test", "proof", () => new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(5000);
  expect(await pending).toBe("ERROR");
});

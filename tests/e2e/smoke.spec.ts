import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { PASSWORD } from "./helpers";

test("deployment smoke CLI passes against the production server", async () => {
  test.setTimeout(100_000);
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["scripts/smoke.ts", "http://localhost:3100"],
    { env: { ...process.env, SMOKE_PASSWORD: PASSWORD }, timeout: 90_000 },
  );
  expect(stdout).not.toMatch(/^FAIL/m);
  expect(stdout).toContain("PASS");
  expect(stdout).toContain("admin audit verify");
});

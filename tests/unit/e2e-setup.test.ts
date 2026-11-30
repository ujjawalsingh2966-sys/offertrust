import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("refuses to reset any database other than the disposable E2E database", () => {
  expect(() =>
    execFileSync(process.execPath, ["--import", "tsx", "scripts/seed-e2e.ts"], {
      env: { ...process.env, DATABASE_URL: "pglite://.data/preview" },
      stdio: "pipe",
    }),
  ).toThrow(/E2E reset requires the disposable database/);
});

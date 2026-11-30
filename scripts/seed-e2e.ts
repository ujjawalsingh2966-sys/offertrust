import { rmSync } from "node:fs";
import { resolve } from "node:path";

// Reset only before the server starts, never when Playwright workers import their config.
if (process.env.DATABASE_URL !== "pglite://./.data/e2e") {
  throw new Error("E2E reset requires the disposable database");
}
const directory = resolve(".data/e2e");
rmSync(directory, { recursive: true, force: true });
await import("./seed");

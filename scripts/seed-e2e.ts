import { rmSync } from "node:fs";
import { resolve } from "node:path";

// Reset only before the server starts, never when Playwright workers import their config.
if (process.env.DATABASE_URL !== "pglite://./.data/e2e") {
  throw new Error("E2E reset requires the disposable database");
}
const directory = resolve(".data/e2e");
rmSync(directory, { recursive: true, force: true });
await import("./seed");
// Only this exact disposable database may use fixture verification. Real users
// must complete provider verification; no production authentication bypass exists.
const { dbReady, getDb, closeDb, schema } = await import("../src/server/db/client");
await dbReady();
await getDb().update(schema.users).set({ emailVerified: true, privacyDiscoverable: true });
await closeDb();

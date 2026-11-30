import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
// Self-contained (no local imports) so Node can run it directly: `npm run migrate`.
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const migrationsFolder = "drizzle";

/** Applies all pending migrations (tables, then the audit_events immutability triggers). Safe to re-run. */
export async function runMigrations(url: string): Promise<void> {
  if (/^postgres(ql)?:\/\//.test(url)) {
    const pool = new Pool({ connectionString: url, max: 1 });
    try {
      await migratePg(drizzlePg({ client: pool }), { migrationsFolder });
    } finally {
      await pool.end();
    }
  } else if (url.startsWith("pglite://")) {
    const dir = url.slice("pglite://".length);
    if (dir !== "memory") mkdirSync(dirname(dir), { recursive: true });
    const client = new PGlite(dir === "memory" ? undefined : dir);
    try {
      await migratePglite(drizzlePglite({ client }), { migrationsFolder });
    } finally {
      await client.close();
    }
  } else {
    throw new Error("DATABASE_URL must start with postgres://, postgresql:// or pglite://");
  }
}

// `--if-deploy` is used by `vercel-build`: CI and local builds (placeholder DATABASE_URL) must never connect.
const skipBuild =
  process.argv.includes("--if-deploy") &&
  process.env.RUN_MIGRATIONS !== "1" &&
  (process.env.VERCEL !== "1" || process.env.VERCEL_ENV === "preview");
if (process.argv[1]?.endsWith("migrate.ts") && skipBuild) {
  console.log("migrations skipped (not a Vercel production build; set RUN_MIGRATIONS=1 to force)");
} else if (process.argv[1]?.endsWith("migrate.ts")) {
  runMigrations(process.env.DATABASE_URL ?? "").then(
    () => console.log("migrations applied"),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : "migration failed");
      process.exit(1);
    },
  );
}

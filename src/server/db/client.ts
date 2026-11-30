import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

export { schema };
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

let db: Db | undefined;
let ready: Promise<void> = Promise.resolve();

/** Lazy singleton. `postgres(ql)://` uses a pg Pool; `pglite://memory` or `pglite://<dir>` uses PGlite. */
export function getDb(): Db {
  if (db) return db;
  const url = process.env.DATABASE_URL ?? "";
  if (/^postgres(ql)?:\/\//.test(url)) {
    const max = Number(process.env.DB_POOL_MAX) || 5;
    db = drizzlePg({ client: new Pool({ connectionString: url, max }), schema });
  } else if (url.startsWith("pglite://")) {
    const dir = url.slice("pglite://".length);
    const local = drizzlePglite({ client: new PGlite(dir === "memory" ? undefined : dir), schema });
    ready = migratePglite(local, { migrationsFolder: "drizzle" });
    db = local;
  } else {
    // The value is deliberately not echoed: it may be a connection string with a password.
    throw new Error("DATABASE_URL must start with postgres://, postgresql:// or pglite://");
  }
  return db;
}

/** Resolves once a PGlite database has its migrations applied (immediate for pg). Await before the first query in dev. */
export function dbReady(): Promise<void> {
  getDb();
  return ready;
}

import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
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

type Connection = { db: Db; ready: Promise<void>; close: () => Promise<void> };
// Next bundles routes and Server Components separately; they must share one PGlite instance.
const shared = globalThis as typeof globalThis & { offertrustConnection?: Connection };

/** Lazy process-wide connection shared across Next route and Server Component bundles. */
export function getDb(): Db {
  if (shared.offertrustConnection) return shared.offertrustConnection.db;
  const url = process.env.DATABASE_URL ?? "";
  if (/^postgres(ql)?:\/\//.test(url)) {
    const max = Number(process.env.DB_POOL_MAX) || 5;
    const pool = new Pool({ connectionString: url, max });
    shared.offertrustConnection = {
      db: drizzlePg({ client: pool, schema }),
      ready: Promise.resolve(),
      close: () => pool.end(),
    };
  } else if (url.startsWith("pglite://")) {
    const dir = url.slice("pglite://".length);
    if (dir !== "memory") mkdirSync(dirname(dir), { recursive: true });
    const client = new PGlite(dir === "memory" ? undefined : dir);
    const local = drizzlePglite({ client, schema });
    shared.offertrustConnection = {
      db: local,
      ready: migratePglite(local, { migrationsFolder: "drizzle" }),
      close: () => client.close(),
    };
  } else {
    throw new Error("DATABASE_URL must start with postgres://, postgresql:// or pglite://");
  }
  return shared.offertrustConnection.db;
}

/** Await local migrations before querying. PostgreSQL migrations run explicitly at deployment. */
export function dbReady(): Promise<void> {
  getDb();
  return shared.offertrustConnection!.ready;
}

/** Flush persistent local data and release the pool before CLI processes exit. */
export async function closeDb(): Promise<void> {
  const connection = shared.offertrustConnection;
  if (!connection) return;
  await connection.ready;
  await connection.close();
  delete shared.offertrustConnection;
}

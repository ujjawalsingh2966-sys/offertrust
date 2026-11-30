import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { schema, type Db } from "../../src/server/db/client";

const { users, organizations, institutions } = schema;
let n = 0;

/** Fresh in-memory PGlite with the production migrations (tables + audit trigger) applied. */
export async function createTestDb(): Promise<{ db: Db; client: PGlite; close(): Promise<void> }> {
  const client = new PGlite();
  const pg = drizzle({ client, schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  return { db: pg, client, close: () => client.close() };
}

export async function makeInstitution(db: Db, o: Partial<typeof institutions.$inferInsert> = {}) {
  const [row] = await db
    .insert(institutions)
    .values({ name: `Institute ${++n}`, ...o })
    .returning();
  return row;
}

/** Defaults to an ACTIVE CANDIDATE with a fresh institution; other roles need no institution. */
export async function makeUser(db: Db, o: Partial<typeof users.$inferInsert> = {}) {
  const role = o.role ?? "CANDIDATE";
  const needsInstitution = role === "CANDIDATE" || role === "PLACEMENT_COORDINATOR";
  const institutionId =
    o.institutionId ?? (needsInstitution ? (await makeInstitution(db)).id : undefined);
  const [row] = await db
    .insert(users)
    .values({
      role,
      fullName: `User ${++n}`,
      email: `user${n}@example.test`,
      passwordHash: "x-placeholder-hash",
      ...o,
      institutionId,
    })
    .returning();
  return row;
}

export async function makeOrg(db: Db, o: Partial<typeof organizations.$inferInsert> = {}) {
  const [row] = await db
    .insert(organizations)
    .values({
      legalName: `Org ${++n} Pvt Ltd`,
      emailDomain: `org${n}.example.test`,
      dnsToken: `token-${n}`,
      ...o,
    })
    .returning();
  return row;
}

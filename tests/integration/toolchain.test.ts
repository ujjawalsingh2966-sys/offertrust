import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { customType, pgTable, jsonb, uuid } from "drizzle-orm/pg-core";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { eq, sql } from "drizzle-orm";
import { Pool } from "pg";

// Guards the pinned drizzle-orm + PGlite combination that later tasks build on.
// PGlite is created in memory per test file, so files never share state.

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });
const docs = pgTable("docs", {
  id: uuid("id").primaryKey().defaultRandom(),
  body: bytea("body").notNull(),
  meta: jsonb("meta").$type<{ a: number }>(),
});

const client = new PGlite();
const db = drizzlePglite({ client });

// Drizzle wraps driver errors; the SQLSTATE and server message live on `cause`.
async function failure(p: Promise<unknown>) {
  const e = (await p.then(
    () => null,
    (x: unknown) => x,
  )) as { cause?: { code?: string; message?: string } } | null;
  expect(e).not.toBeNull();
  return e!.cause!;
}

beforeAll(async () => {
  await client.exec(`
    create table docs (id uuid primary key default gen_random_uuid(), body bytea not null, meta jsonb);
    create table items (
      id serial primary key,
      qty int not null check (qty > 0),
      org int,
      fp text,
      note text not null default ''
    );
    create unique index items_org_fp on items (org, fp) where org is not null;
    create function block_update() returns trigger language plpgsql as
      $$ begin raise exception 'items are immutable' using errcode = 'P0001'; end $$;
    create table frozen (id int primary key, v int);
    create trigger frozen_no_update before update on frozen
      for each row execute function block_update();
  `);
});

afterAll(async () => {
  await client.close();
});

describe("drizzle-orm/pglite toolchain", () => {
  it("round-trips uuid default, bytea and jsonb through drizzle", async () => {
    const body = new Uint8Array([0, 1, 255]);
    const [row] = await db
      .insert(docs)
      .values({ body, meta: { a: 1 } })
      .returning();
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.body).toEqual(body);
    expect(row.meta).toEqual({ a: 1 });
    const [again] = await db.select().from(docs).where(eq(docs.id, row.id));
    expect(again).toEqual(row);
  });

  it("rolls back a transaction that throws", async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`insert into items (qty) values (1)`);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const r = await db.execute<{ c: number }>(sql`select count(*)::int c from items`);
    expect(r.rows[0].c).toBe(0);
  });

  it("takes pg_advisory_xact_lock and releases it when the transaction ends", async () => {
    const held = () =>
      db.execute<{ c: number }>(
        sql`select count(*)::int c from pg_locks where locktype = 'advisory'`,
      );
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(42)`);
      const r = await tx.execute<{ c: number }>(
        sql`select count(*)::int c from pg_locks where locktype = 'advisory'`,
      );
      expect(r.rows[0].c).toBe(1);
    });
    expect((await held()).rows[0].c).toBe(0);
  });

  it("rejects UPDATE through a BEFORE UPDATE trigger", async () => {
    await client.exec(`insert into frozen values (1, 1)`);
    const cause = await failure(db.execute(sql`update frozen set v = 2`));
    expect(cause.code).toBe("P0001");
    expect(cause.message).toBe("items are immutable");
  });

  it("enforces CHECK constraints", async () => {
    const cause = await failure(db.execute(sql`insert into items (qty) values (0)`));
    expect(cause.code).toBe("23514");
  });

  it("enforces a partial unique index only where the predicate holds", async () => {
    await db.execute(
      sql`insert into items (qty, org, fp) values (1, 1, 'a'), (1, null, 'a'), (1, null, 'a')`,
    );
    const cause = await failure(
      db.execute(sql`insert into items (qty, org, fp) values (1, 1, 'a')`),
    );
    expect(cause.code).toBe("23505");
  });
});

describe("drizzle-orm/node-postgres typing", () => {
  it("shares one PgDatabase type with the PGlite driver", async () => {
    // No connection is made until the first query, so this only checks that both compile.
    const pool = new Pool({ connectionString: "postgres://u:p@localhost:5432/x", max: 1 });
    const prod: PgDatabase<PgQueryResultHKT> = drizzlePg({ client: pool });
    const test: PgDatabase<PgQueryResultHKT> = db;
    expect([prod, test]).toHaveLength(2);
    await pool.end();
  });
});

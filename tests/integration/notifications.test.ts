import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, makeUser } from "../helpers/test-db";
import { createSession, cookieName } from "../../src/server/services/session";
import { notify } from "../../src/server/services/notification";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { GET as list } from "../../src/app/api/notifications/route";
import { GET as unread } from "../../src/app/api/notifications/unread-count/route";
import { POST as readAll } from "../../src/app/api/notifications/read-all/route";
import { POST as readOne } from "../../src/app/api/notifications/[id]/read/route";
import { schema, type Db } from "../../src/server/db/client";

const ORIGIN = "http://localhost:3000";
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb());
}, 60_000);
afterAll(() => close());
beforeEach(() => setTestDeps({ db, appOrigin: () => ORIGIN }));
afterAll(() => resetTestDeps());

async function as(userId: string) {
  const { token } = await createSession(db, userId);
  return { cookie: `${cookieName(false)}=${token}`, origin: ORIGIN };
}

describe("notifications", () => {
  it("lists newest first, caps page size at 50, counts and marks read owner-only", async () => {
    const a = await makeUser(db);
    const b = await makeUser(db);
    for (let i = 0; i < 55; i++) await notify(db, { userId: a.id, type: "T", title: `n${i}` });
    await notify(db, { userId: b.id, type: "T", title: "mine" });
    const h = await as(a.id);

    const page = await (
      await list(new Request(`${ORIGIN}/api/notifications?limit=50`, { headers: h }))
    ).json();
    expect(page.notifications).toHaveLength(50);
    expect(page.notifications[0].payload.title).toBe("n54");
    const tooBig = await list(new Request(`${ORIGIN}/api/notifications?limit=51`, { headers: h }));
    expect(tooBig.status).toBe(400);

    const count = async (hh: typeof h) =>
      (
        await (
          await unread(new Request(`${ORIGIN}/api/notifications/unread-count`, { headers: hh }))
        ).json()
      ).count;
    expect(await count(h)).toBe(55);

    const [foreign] = await db
      .select()
      .from(schema.notifications)
      .where((await import("drizzle-orm")).eq(schema.notifications.userId, b.id));
    const res = await readOne(
      new Request(`${ORIGIN}/api/notifications/${foreign.id}/read`, { method: "POST", headers: h }),
      { params: Promise.resolve({ id: foreign.id }) },
    );
    expect(res.status).toBe(404);
    const [own] = page.notifications;
    const ok = await readOne(
      new Request(`${ORIGIN}/api/notifications/${own.id}/read`, { method: "POST", headers: h }),
      { params: Promise.resolve({ id: own.id }) },
    );
    expect(ok.status).toBe(200);
    expect(await count(h)).toBe(54);

    await readAll(
      new Request(`${ORIGIN}/api/notifications/read-all`, { method: "POST", headers: h }),
    );
    expect(await count(h)).toBe(0);
    expect(await count(await as(b.id))).toBe(1);
  });

  it("rejects unauthenticated and malformed ids", async () => {
    expect((await list(new Request(`${ORIGIN}/api/notifications`))).status).toBe(401);
    const u = await makeUser(db);
    const res = await readOne(
      new Request(`${ORIGIN}/api/notifications/x/read`, {
        method: "POST",
        headers: await as(u.id),
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(res.status).toBe(404);
  });
});

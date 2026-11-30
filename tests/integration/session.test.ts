import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { schema, type Db } from "../../src/server/db/client";
import {
  cookieName,
  createSession,
  deleteSession,
  deleteUserSessions,
  getSessionUser,
  sessionCookieOptions,
} from "../../src/server/services/session";
import { createTestDb, makeUser } from "../helpers/test-db";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
}, 60_000);
afterAll(() => close());

describe("sessions", () => {
  it("round-trips, stores only sha256(token), and issues a 12h 32-byte token", async () => {
    const user = await makeUser(db);
    const now = new Date("2025-01-01T00:00:00Z");
    const { token, expiresAt } = await createSession(db, user.id, now);

    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(expiresAt.getTime() - now.getTime()).toBe(12 * 3600_000);
    expect(await getSessionUser(db, token, now)).toEqual({
      id: user.id,
      role: "CANDIDATE",
      fullName: user.fullName,
      email: user.email,
      institutionId: user.institutionId,
      status: "ACTIVE",
    });

    const rows = await db.select().from(schema.sessions).where(eq(schema.sessions.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(await getSessionUser(db, token + "x", now)).toBeNull();
  });

  it("returns null once expired", async () => {
    const user = await makeUser(db);
    const now = new Date("2025-01-01T00:00:00Z");
    const { token, expiresAt } = await createSession(db, user.id, now);
    expect(await getSessionUser(db, token, new Date(expiresAt.getTime() - 1))).not.toBeNull();
    expect(await getSessionUser(db, token, expiresAt)).toBeNull();
  });

  it("returns null for suspended users", async () => {
    const user = await makeUser(db);
    const { token } = await createSession(db, user.id);
    await db.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, user.id));
    expect(await getSessionUser(db, token)).toBeNull();
  });

  it("deleteSession and deleteUserSessions invalidate immediately", async () => {
    const user = await makeUser(db);
    const a = await createSession(db, user.id);
    const b = await createSession(db, user.id);
    const c = await createSession(db, user.id);
    expect(a.token).not.toBe(b.token);

    await deleteSession(db, a.token);
    expect(await getSessionUser(db, a.token)).toBeNull();
    expect(await getSessionUser(db, b.token)).not.toBeNull();

    await deleteUserSessions(db, user.id);
    expect(await getSessionUser(db, b.token)).toBeNull();
    expect(await getSessionUser(db, c.token)).toBeNull();
  });

  it("cookie helpers", () => {
    expect(cookieName(true)).toBe("__Host-session");
    expect(cookieName(false)).toBe("session");
    expect(sessionCookieOptions(new Date(0))).toMatchObject({
      httpOnly: true,
      secure: false, // NODE_ENV=test
      sameSite: "lax",
      path: "/",
    });
    vi.stubEnv("NODE_ENV", "production");
    expect(sessionCookieOptions(new Date(0)).secure).toBe(true);
    vi.unstubAllEnvs();
  });
});

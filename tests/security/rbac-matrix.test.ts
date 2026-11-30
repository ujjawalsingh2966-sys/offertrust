import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { schema } from "../../src/server/db/client";
import { createSession, type UserRole } from "../../src/server/services/session";
import { ORIGIN } from "../helpers/http";
import { createTestDb, makeOrg, makeUser } from "../helpers/test-db";
import { cases as auth } from "./matrix/auth";
import { cases as consent } from "./matrix/consent";
import { cases as dash } from "./matrix/dash";
import { cases as fraud } from "./matrix/fraud";
import { cases as offers } from "./matrix/offers";
import { cases as orgs } from "./matrix/orgs";
import { cases as upload } from "./matrix/upload";

type Row = {
  method: string;
  path: string;
  roles: readonly UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED" | "CRON";
};
const matrix: Row[] = [
  ...[auth, consent, dash, fraud, offers, orgs, upload].flat(),
  { method: "GET", path: "/api/cron/maintenance", roles: "CRON" },
];
const ROLES: UserRole[] = [
  "CANDIDATE",
  "HR",
  "COMPANY_ADMIN",
  "PLACEMENT_COORDINATOR",
  "PLATFORM_ADMIN",
];
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";
const API_DIR = "src/app/api";

type Handler = (r: Request, c?: { params?: Promise<Record<string, string>> }) => Promise<Response>;
const loaders = import.meta.glob<Record<string, Handler>>("../../src/app/api/**/route.ts");

/** "admin/reports/[id]/assign/route.ts" -> "/api/admin/reports/:id/assign". */
const toPath = (file: string) =>
  `/api/${file.replace(/\/?route\.ts$/, "")}`.replace(/\[(\w+)\]/g, ":$1").replace(/\/$/, "");
const loadRoute = (path: string) => {
  const key = Object.keys(loaders).find((k) => toPath(k.split("/api/")[1]) === path);
  if (!key) throw new Error(`No route file for ${path}`);
  return loaders[key]();
};

/** Every (method, path) the filesystem exposes. */
function actualRoutes(): string[] {
  return (readdirSync(API_DIR, { recursive: true }) as string[])
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith("route.ts"))
    .flatMap((f) =>
      [
        ...readFileSync(`${API_DIR}/${f}`, "utf8").matchAll(
          /export const (GET|POST|PUT|PATCH|DELETE)\b/g,
        ),
      ].map((m) => `${m[1]} ${toPath(f)}`),
    );
}

let t: Awaited<ReturnType<typeof createTestDb>>;
const userIds = {} as Record<UserRole, string>;
beforeAll(async () => {
  t = await createTestDb();
  for (const role of ROLES) userIds[role] = (await makeUser(t.db, { role })).id;
  // Realistic HR and company admin so allowed calls reach the service instead of failing on missing membership.
  const org = await makeOrg(t.db, { status: "VERIFIED", adminUserId: userIds.COMPANY_ADMIN });
  await t.db
    .insert(schema.orgMemberships)
    .values({ orgId: org.id, userId: userIds.HR, status: "APPROVED" });
});
afterAll(() => t.close());
beforeEach(() => {
  resetTestDeps();
  setTestDeps({ db: t.db, appOrigin: () => ORIGIN });
});

const request = async (row: Row, role: UserRole | null) => {
  const mod = await loadRoute(row.path);
  const handler = mod[row.method];
  const headers: Record<string, string> = {};
  if (WRITES.has(row.method)) {
    headers.origin = ORIGIN;
    headers["content-type"] = "application/json";
  }
  // A fresh session per call: logout (and similar) must not break later cases.
  if (role) headers.cookie = `session=${(await createSession(t.db, userIds[role])).token}`;
  const url = `${ORIGIN}${row.path.replaceAll(":id", SAMPLE_ID)}`;
  const body = WRITES.has(row.method) ? "{}" : undefined;
  return handler(new Request(url, { method: row.method, headers, body }), {
    params: Promise.resolve({ id: SAMPLE_ID }),
  });
};

describe("RBAC matrix: every route x {anonymous, 5 roles}", () => {
  let exercised = 0;
  afterAll(() => console.info(`RBAC matrix: ${exercised} route x identity cases exercised`));
  it.each(matrix.map((r) => [`${r.method} ${r.path}`, r] as const))(
    "%s",
    async (_n, row) => {
      for (const role of [null, ...ROLES]) {
        const res = await request(row, role);
        const label = `${row.method} ${row.path} as ${role ?? "anonymous"}`;
        const allowed =
          row.roles === "PUBLIC" ||
          (role !== null && (row.roles === "ANY_AUTHENTICATED" || row.roles.includes(role)));
        // A service-level 403 (e.g. "No active consent grant") is business logic; only the gate's own messages count as RBAC.
        const gate = (
          await res
            .clone()
            .json()
            .catch(() => null)
        )?.error?.message;
        const denied = res.status === 401 || (res.status === 403 && gate === "Not permitted");
        if (allowed) {
          expect(denied, `${label} wrongly denied`).toBe(false);
          expect(res.status, `${label} must not fail internally`).toBeLessThan(500);
        } else {
          expect(res.status, `${label} must be denied`).toBe(
            role === null || row.roles === "CRON" ? 401 : 403,
          );
          expect(denied, `${label} must be denied by the role gate`).toBe(true);
        }
        exercised++;
      }
    },
    60_000,
  );
});

describe("RBAC matrix completeness", () => {
  it("covers every exported route handler and names no route that does not exist", () => {
    const covered = new Set(matrix.map((r) => `${r.method} ${r.path}`));
    const actual = new Set(actualRoutes());
    const uncovered = [...actual].filter((r) => !covered.has(r));
    const stale = [...covered].filter((r) => !actual.has(r));
    expect({ uncovered, stale }).toEqual({ uncovered: [], stale: [] });
    expect(covered.size).toBe(matrix.length); // no duplicate rows
  });
});

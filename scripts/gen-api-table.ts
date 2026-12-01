// Prints the README API table from the route files. Run: npm run docs:api
// The README block between <!-- API:START --> and <!-- API:END --> must match this output (tests/unit/readme-api-sync.test.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const API_DIR = join(ROOT, "src", "app", "api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export type Route = { method: string; path: string; roles: string };

// A route without an entry here fails the generator, so new routes cannot ship undocumented.
export const PURPOSES: Record<string, string> = {
  "GET /api/health": "App and database availability only",
  "GET /api/cron/maintenance":
    "Bearer CRON_SECRET only: expire offers and purge stale operational records",
  "GET /api/public-keys": "Public key history and status; optional key ID lookup",
  "GET /api/public-key": "Ed25519 public key for offline signature checks",
  "GET /api/institutions": "Institutions for the registration form",
  "GET /api/orgs/verified": "Verified organizations (names only)",
  "GET /api/transparency": "Aggregated verified-offer statistics, k-anonymity suppressed",
  "GET /api/blacklist": "Public blacklist of enforced entries (appeal label shown)",
  "POST /api/public/verify": "Verify a letter by SHA-256 hash and/or offer code",
  "POST /api/auth/register":
    "Register as candidate, company admin or HR (HR joins a verified organization)",
  "POST /api/auth/verify-email": "Verify user email using a Firebase ID token",
  "POST /api/auth/recover-identity":
    "Recover legacy identity with app credentials and fresh verified Google proof",
  "POST /api/auth/resend-verification": "Credential-bound, rate-limited verification recovery",
  "POST /api/auth/login": "Log in, set the session cookie",
  "POST /api/auth/logout": "Destroy the session",
  "GET /api/auth/me": "Current user",
  "PATCH /api/me": "Update own profile and candidate discoverability",
  "POST /api/offers": "Issue and sign an offer letter",
  "GET /api/offers": "List offers visible to the caller (limit max 50)",
  "GET /api/offers/:id": "Offer detail with status history",
  "POST /api/offers/:id/status": "Change lifecycle status (allowed transitions only)",
  "POST /api/uploads": "Upload a letter PDF for analysis and verification",
  "GET /api/documents/:id": "Download a stored letter (decrypted, authorized callers only)",
  "GET /api/review/queue": "HR queue of candidate-uploaded letters for the organization",
  "POST /api/review/:id/verify": "Confirm the fields and mark an upload verified",
  "POST /api/review/:id/reject": "Reject an upload with a reason",
  "GET /api/compare":
    "Candidate's own offers next to aggregated peer data (k-anonymity suppressed)",
  "POST /api/hr/other-offer-check": "Ask whether a candidate holds another offer (needs consent)",
  "POST /api/consent/requests": "HR requests access to a candidate's offer data",
  "GET /api/consent/requests": "List consent requests",
  "POST /api/consent/requests/:id/decide": "Candidate approves or denies a request",
  "POST /api/consent/grants/:id/revoke": "Candidate revokes a grant",
  "GET /api/consent/shared": "Data HR may see under active grants",
  "GET /api/consent/access-log": "Candidate's log of who accessed what",
  "GET /api/notifications": "List notifications (limit max 50)",
  "GET /api/notifications/unread-count": "Unread notification count",
  "POST /api/notifications/read-all": "Mark all notifications read",
  "POST /api/notifications/:id/read": "Mark one notification read",
  "GET /api/org/members": "Organization membership requests and members",
  "POST /api/org/members/:id/approve": "Approve an HR member",
  "POST /api/org/members/:id/revoke": "Revoke an HR member",
  "POST /api/reports": "Report a suspicious offer or party",
  "GET /api/reports/mine": "Reports filed by the caller",
  "POST /api/appeals": "Appeal a blacklist entry",
  "GET /api/appeals/mine": "Appeals filed by the caller",
  "GET /api/coordinator/dashboard": "Placement statistics for the coordinator's institution",
  "GET /api/admin/dashboard": "Platform-wide statistics",
  "GET /api/admin/orgs": "Organizations awaiting or past verification",
  "POST /api/admin/orgs/:id/verify": "Verify an organization",
  "POST /api/admin/orgs/:id/check-dns": "Check advisory DNS TXT ownership proof",
  "POST /api/admin/orgs/:id/reject": "Reject an organization",
  "GET /api/admin/review/queue": "Admin queue of unrouted uploads",
  "POST /api/admin/review/:id/reassign": "Reassign an upload to a verified organization",
  "GET /api/admin/reports": "Fraud reports queue",
  "POST /api/admin/reports/:id/assign": "Assign a report to an admin",
  "POST /api/admin/reports/:id/notes": "Add an investigation note",
  "GET /api/admin/reports/:id/evidence": "Download report evidence",
  "POST /api/admin/reports/:id/decide": "Decide a report; may create a blacklist entry",
  "POST /api/admin/blacklist": "Create a blacklist entry",
  "POST /api/admin/appeals/:id/resolve": "Resolve an appeal",
  "POST /api/admin/coordinators": "Create a placement coordinator",
  "GET /api/admin/users": "List users (limit max 50)",
  "POST /api/admin/users/:id/suspend": "Suspend a user and end their sessions",
  "POST /api/admin/users/:id/reactivate": "Reactivate a user",
  "POST /api/admin/audit/verify": "Recompute and verify the audit hash chain",
};

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : e.name === "route.ts" ? [join(dir, e.name)] : [],
  );
}

function rolesOf(source: string, method: string): string {
  const start = source.indexOf(`export const ${method} = defineRoute(`);
  const m = /roles:\s*("[A-Z_]+"|\[[^\]]*\])/.exec(source.slice(start));
  if (!m) throw new Error(`no roles found for ${method}`);
  return m[1]!
    .replace(/["[\]]/g, "")
    .replace(/\s*,\s*/g, ", ")
    .trim();
}

export function collectRoutes(): Route[] {
  const routes: Route[] = [];
  for (const file of walk(API_DIR)) {
    const source = readFileSync(file, "utf8");
    const dir = relative(API_DIR, join(file, ".."));
    const path = "/api" + (dir ? "/" + dir.split(sep).join("/") : "").replace(/\[(\w+)\]/g, ":$1");
    for (const method of METHODS) {
      if (
        source.includes(`export const ${method} = `) ||
        source.includes(`export async function ${method}(`)
      ) {
        routes.push({ method, path, roles: rolesOf(source, method) });
      }
    }
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

export function renderTable(routes: Route[] = collectRoutes()): string {
  const rows = routes.map((r) => {
    const purpose = PURPOSES[`${r.method} ${r.path}`];
    if (!purpose)
      throw new Error(`Add a purpose for ${r.method} ${r.path} in scripts/gen-api-table.ts`);
    return `| ${r.method} | \`${r.path}\` | ${r.roles} | ${purpose} |`;
  });
  return ["| Method | Path | Roles | Purpose |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(renderTable());
}

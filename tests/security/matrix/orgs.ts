import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "GET", path: "/api/notifications", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/notifications/unread-count", roles: "ANY_AUTHENTICATED" },
  { method: "POST", path: "/api/notifications/:id/read", roles: "ANY_AUTHENTICATED" },
  { method: "POST", path: "/api/notifications/read-all", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/orgs/verified", roles: "PUBLIC" },
  { method: "GET", path: "/api/admin/orgs", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/orgs/:id/verify", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/orgs/:id/check-dns", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/orgs/:id/reject", roles: ["PLATFORM_ADMIN"] },
  { method: "GET", path: "/api/org/members", roles: ["COMPANY_ADMIN"] },
  { method: "POST", path: "/api/org/members/:id/approve", roles: ["COMPANY_ADMIN"] },
  { method: "POST", path: "/api/org/members/:id/revoke", roles: ["COMPANY_ADMIN"] },
  { method: "GET", path: "/api/admin/users", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/users/:id/suspend", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/users/:id/reactivate", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/coordinators", roles: ["PLATFORM_ADMIN"] },
];

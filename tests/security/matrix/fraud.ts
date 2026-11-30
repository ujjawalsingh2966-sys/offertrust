import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "POST", path: "/api/reports", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/reports/mine", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/admin/reports", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/reports/:id/assign", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/reports/:id/notes", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/reports/:id/decide", roles: ["PLATFORM_ADMIN"] },
  { method: "GET", path: "/api/admin/reports/:id/evidence", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/blacklist", roles: ["PLATFORM_ADMIN"] },
  { method: "GET", path: "/api/blacklist", roles: "PUBLIC" },
  { method: "POST", path: "/api/appeals", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/appeals/mine", roles: "ANY_AUTHENTICATED" },
  { method: "POST", path: "/api/admin/appeals/:id/resolve", roles: ["PLATFORM_ADMIN"] },
];

import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "GET", path: "/api/transparency", roles: "PUBLIC" },
  { method: "GET", path: "/api/compare", roles: ["CANDIDATE"] },
  { method: "GET", path: "/api/coordinator/dashboard", roles: ["PLACEMENT_COORDINATOR"] },
  { method: "GET", path: "/api/admin/dashboard", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/audit/verify", roles: ["PLATFORM_ADMIN"] },
];

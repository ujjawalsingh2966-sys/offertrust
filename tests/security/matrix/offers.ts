import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: string;
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "POST", path: "/api/offers", roles: ["HR"] },
  {
    method: "GET",
    path: "/api/offers",
    roles: ["CANDIDATE", "HR", "COMPANY_ADMIN", "PLATFORM_ADMIN"],
  },
  {
    method: "GET",
    path: "/api/offers/:id",
    roles: ["CANDIDATE", "HR", "COMPANY_ADMIN", "PLATFORM_ADMIN"],
  },
  { method: "POST", path: "/api/offers/:id/status", roles: ["CANDIDATE", "HR"] },
  { method: "GET", path: "/api/documents/:id", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/public-key", roles: "PUBLIC" },
  { method: "GET", path: "/api/public-keys", roles: "PUBLIC" },
];

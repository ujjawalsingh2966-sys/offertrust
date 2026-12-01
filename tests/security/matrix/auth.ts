import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "POST", path: "/api/auth/register", roles: "PUBLIC" },
  { method: "POST", path: "/api/auth/recover-identity", roles: "PUBLIC" },
  { method: "POST", path: "/api/auth/resend-verification", roles: "PUBLIC" },
  { method: "POST", path: "/api/auth/verify-email", roles: "PUBLIC" },
  { method: "POST", path: "/api/auth/login", roles: "PUBLIC" },
  { method: "POST", path: "/api/auth/logout", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/auth/me", roles: "ANY_AUTHENTICATED" },
  { method: "PATCH", path: "/api/me", roles: "ANY_AUTHENTICATED" },
  { method: "GET", path: "/api/institutions", roles: "PUBLIC" },
  { method: "GET", path: "/api/health", roles: "PUBLIC" },
];

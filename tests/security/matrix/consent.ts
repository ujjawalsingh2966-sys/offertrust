import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "POST", path: "/api/hr/other-offer-check", roles: ["HR"] },
  { method: "POST", path: "/api/consent/requests", roles: ["HR"] },
  { method: "GET", path: "/api/consent/requests", roles: ["HR", "CANDIDATE"] },
  { method: "POST", path: "/api/consent/requests/:id/decide", roles: ["CANDIDATE"] },
  { method: "POST", path: "/api/consent/grants/:id/revoke", roles: ["CANDIDATE"] },
  { method: "GET", path: "/api/consent/shared", roles: ["HR"] },
  { method: "GET", path: "/api/consent/access-log", roles: ["CANDIDATE"] },
];

import type { UserRole } from "../../../src/server/services/session";

export const cases: Array<{
  method: string;
  path: string;
  roles: UserRole[] | "PUBLIC" | "ANY_AUTHENTICATED";
}> = [
  { method: "POST", path: "/api/uploads", roles: ["CANDIDATE"] },
  { method: "GET", path: "/api/review/queue", roles: ["HR"] },
  { method: "POST", path: "/api/review/:id/verify", roles: ["HR"] },
  { method: "POST", path: "/api/review/:id/reject", roles: ["HR", "PLATFORM_ADMIN"] },
  { method: "GET", path: "/api/admin/review/queue", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/admin/review/:id/reassign", roles: ["PLATFORM_ADMIN"] },
  { method: "POST", path: "/api/public/verify", roles: "PUBLIC" },
];

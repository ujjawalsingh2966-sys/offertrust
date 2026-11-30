import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { searchUsers } from "../../../../server/services/user-admin";

const page = {
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  query: z.strictObject({
    ...page,
    q: z.string().max(100).optional(),
    role: z
      .enum(["CANDIDATE", "COMPANY_ADMIN", "HR", "PLACEMENT_COORDINATOR", "PLATFORM_ADMIN"])
      .optional(),
  }),
  handler: async ({ query, deps }) => jsonOk({ users: await searchUsers(deps.db, query) }),
});

import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { listAdminQueue } from "../../../../../server/services/verification";

export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  query: z.strictObject({
    limit: z.coerce.number().int().min(1).max(50).optional(),
    offset: z.coerce.number().int().min(0).optional(),
  }),
  handler: async ({ deps, query }) => jsonOk({ items: await listAdminQueue(deps.db, query) }),
});

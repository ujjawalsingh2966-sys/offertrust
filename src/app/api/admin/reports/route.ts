import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listAdmin } from "../../../../server/services/fraud";

export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  query: z.strictObject({
    status: z.enum(["OPEN", "UNDER_INVESTIGATION", "SUBSTANTIATED", "DISMISSED"]).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  handler: async ({ query, deps }) => jsonOk({ reports: await listAdmin(deps.db, query) }),
});

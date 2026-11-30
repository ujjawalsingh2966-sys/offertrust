import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listOrgsByStatus } from "../../../../server/services/organization";

export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  query: z.strictObject({ status: z.enum(["PENDING", "VERIFIED", "REJECTED"]).default("PENDING") }),
  handler: async ({ query, deps }) =>
    jsonOk({ organizations: await listOrgsByStatus(deps.db, query.status) }),
});

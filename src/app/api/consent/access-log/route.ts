import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listAccessLog } from "../../../../server/services/consent";

export const GET = defineRoute({
  roles: ["CANDIDATE"],
  query: z.strictObject({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  handler: async ({ actor, query, deps }) =>
    jsonOk({ entries: await listAccessLog(deps.db, actor, query) }),
});

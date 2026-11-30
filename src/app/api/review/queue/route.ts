import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listHrQueue } from "../../../../server/services/verification";

export const GET = defineRoute({
  roles: ["HR"],
  query: z.strictObject({
    limit: z.coerce.number().int().min(1).max(50).optional(),
    offset: z.coerce.number().int().min(0).optional(),
  }),
  handler: async ({ actor, deps, query }) =>
    jsonOk({ items: await listHrQueue(deps.db, actor, query) }),
});

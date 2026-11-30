import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { listPublic } from "../../../server/services/blacklist";

export const GET = defineRoute({
  roles: "PUBLIC",
  query: z.strictObject({
    limit: z.coerce.number().int().min(1).max(50).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  handler: async ({ query, deps }) => jsonOk({ entries: await listPublic(deps.db, query) }),
});

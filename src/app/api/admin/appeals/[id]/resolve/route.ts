import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { resolveAppeal } from "../../../../../../server/services/blacklist";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({
    outcome: z.enum(["UPHELD", "OVERTURNED"]),
    reason: z.string().trim().min(20).max(2000),
  }),
  handler: async ({ actor, body, params, deps }) =>
    jsonOk(await resolveAppeal(deps.db, actor, String(params.id), body.outcome, body.reason)),
});

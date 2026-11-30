import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { decideReport } from "../../../../../../server/services/fraud";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({
    decision: z.enum(["SUBSTANTIATED", "DISMISSED"]),
    reason: z.string().trim().min(20).max(2000),
  }),
  handler: async ({ actor, body, params, deps }) =>
    jsonOk(await decideReport(deps.db, actor, String(params.id), body.decision, body.reason)),
});

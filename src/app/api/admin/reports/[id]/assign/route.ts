import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { assignReport } from "../../../../../../server/services/fraud";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ actor, params, deps }) =>
    jsonOk(await assignReport(deps.db, actor, String(params.id))),
});

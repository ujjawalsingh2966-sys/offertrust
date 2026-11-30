import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { revokeGrant } from "../../../../../../server/services/consent";

export const POST = defineRoute({
  roles: ["CANDIDATE"],
  handler: async ({ actor, params, deps }) =>
    jsonOk(await revokeGrant(deps.db, actor, String(params.id))),
});

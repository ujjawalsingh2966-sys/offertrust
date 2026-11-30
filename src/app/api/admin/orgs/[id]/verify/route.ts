import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { decideOrg } from "../../../../../../server/services/organization";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ actor, params, deps }) => {
    await decideOrg(deps.db, actor, String(params.id), { verify: true });
    return jsonOk({ ok: true });
  },
});

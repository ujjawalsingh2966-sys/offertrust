import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { reactivateUser } from "../../../../../../server/services/user-admin";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ actor, params, deps }) => {
    await reactivateUser(deps.db, actor, String(params.id));
    return jsonOk({ ok: true });
  },
});

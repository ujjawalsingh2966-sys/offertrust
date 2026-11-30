import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { markRead } from "../../../../../server/services/notification";

export const POST = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, params, deps }) => {
    await markRead(deps.db, actor.id, String(params.id));
    return jsonOk({ ok: true });
  },
});

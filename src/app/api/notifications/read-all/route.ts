import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { markAllRead } from "../../../../server/services/notification";

export const POST = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps }) => {
    await markAllRead(deps.db, actor.id);
    return jsonOk({ ok: true });
  },
});

import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { unreadCount } from "../../../../server/services/notification";

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps }) => jsonOk({ count: await unreadCount(deps.db, actor.id) }),
});

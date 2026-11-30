import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listMyAppeals } from "../../../../server/services/blacklist";

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps }) => jsonOk({ entries: await listMyAppeals(deps.db, actor.id) }),
});

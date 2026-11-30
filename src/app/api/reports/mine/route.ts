import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listMine } from "../../../../server/services/fraud";

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps }) => jsonOk({ reports: await listMine(deps.db, actor.id) }),
});

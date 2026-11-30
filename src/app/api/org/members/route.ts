import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listMembers } from "../../../../server/services/organization";

export const GET = defineRoute({
  roles: ["COMPANY_ADMIN"],
  handler: async ({ actor, deps }) => jsonOk({ members: await listMembers(deps.db, actor) }),
});

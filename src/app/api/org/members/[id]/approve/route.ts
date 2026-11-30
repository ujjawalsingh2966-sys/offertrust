import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { decideMembership } from "../../../../../../server/services/organization";

export const POST = defineRoute({
  roles: ["COMPANY_ADMIN"],
  handler: async ({ actor, params, deps }) => {
    await decideMembership(deps.db, actor, String(params.id), "approve");
    return jsonOk({ ok: true });
  },
});

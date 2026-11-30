import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { listVerifiedOrgs } from "../../../../server/services/organization";

export const GET = defineRoute({
  roles: "PUBLIC",
  handler: async ({ deps }) => jsonOk({ organizations: await listVerifiedOrgs(deps.db) }),
});

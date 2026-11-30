import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { listInstitutions } from "../../../server/services/auth";

export const GET = defineRoute({
  roles: "PUBLIC",
  handler: async ({ deps }) => jsonOk({ institutions: await listInstitutions(deps.db) }),
});

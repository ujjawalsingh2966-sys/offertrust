import { defineRoute, jsonOk } from "../../../../server/http/define-route";

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor }) => jsonOk({ user: actor }),
});

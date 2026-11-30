import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { env } from "../../../server/env";
import { getCompare } from "../../../server/services/transparency";

export const GET = defineRoute({
  roles: ["CANDIDATE"],
  handler: async ({ deps, actor }) => jsonOk(await getCompare(deps.db, actor, env.K_THRESHOLD)),
});

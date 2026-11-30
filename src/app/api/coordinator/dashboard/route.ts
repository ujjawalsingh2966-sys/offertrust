import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { env } from "../../../../server/env";
import { getCoordinatorDashboard } from "../../../../server/services/dashboards";

export const GET = defineRoute({
  roles: ["PLACEMENT_COORDINATOR"],
  handler: async ({ deps, actor }) =>
    jsonOk(await getCoordinatorDashboard(deps.db, actor, env.K_THRESHOLD)),
});

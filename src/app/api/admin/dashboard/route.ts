import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { getAdminDashboard } from "../../../../server/services/dashboards";

export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ deps, actor }) => jsonOk(await getAdminDashboard(deps.db, actor)),
});

import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { runMaintenance } from "../../../../server/services/maintenance";

export const GET = defineRoute({
  roles: "CRON",
  handler: async ({ deps }) => jsonOk(await runMaintenance(deps.db)),
});

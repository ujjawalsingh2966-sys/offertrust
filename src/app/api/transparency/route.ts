import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { env } from "../../../server/env";
import { getTransparency } from "../../../server/services/transparency";

// Not cached: defineRoute/proxy force no-store on every /api response (design says 60s; left simple).
export const GET = defineRoute({
  roles: "PUBLIC",
  rateLimit: "publicVerifyIp",
  handler: async ({ deps }) => jsonOk(await getTransparency(deps.db, env.K_THRESHOLD)),
});

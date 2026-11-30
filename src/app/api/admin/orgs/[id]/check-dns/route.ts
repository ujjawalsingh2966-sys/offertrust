import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { checkOrganizationDns } from "../../../../../../server/services/organization-dns";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({}),
  rateLimit: "dnsCheck",
  handler: async ({ actor, params, deps }) =>
    jsonOk(await checkOrganizationDns(deps.db, actor, String(params.id))),
});

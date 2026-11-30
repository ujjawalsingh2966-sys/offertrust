import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { decideOrg } from "../../../../../../server/services/organization";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({ reason: z.string().trim().min(10).max(1000) }),
  handler: async ({ actor, body, params, deps }) => {
    await decideOrg(deps.db, actor, String(params.id), { verify: false, reason: body.reason });
    return jsonOk({ ok: true });
  },
});

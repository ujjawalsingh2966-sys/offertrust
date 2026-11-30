import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { suspendUser } from "../../../../../../server/services/user-admin";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({ reason: z.string().trim().min(10).max(1000) }),
  handler: async ({ actor, body, params, deps }) => {
    await suspendUser(deps.db, actor, String(params.id), body.reason);
    return jsonOk({ ok: true });
  },
});

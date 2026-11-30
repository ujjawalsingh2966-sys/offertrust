import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { reassignUpload } from "../../../../../../server/services/verification";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({ orgId: z.uuid() }),
  handler: async ({ actor, deps, body, params }) => {
    await reassignUpload(deps.db, actor, String(params.id), body.orgId);
    return jsonOk({ ok: true });
  },
});

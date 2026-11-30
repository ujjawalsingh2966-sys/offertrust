import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { rejectUpload } from "../../../../../server/services/verification";

export const POST = defineRoute({
  roles: ["HR", "PLATFORM_ADMIN"],
  body: z.strictObject({ reason: z.string().trim().min(10).max(1000) }),
  handler: async ({ actor, deps, body, params }) => {
    await rejectUpload(deps.db, actor, String(params.id), body.reason);
    return jsonOk({ status: "REJECTED" });
  },
});

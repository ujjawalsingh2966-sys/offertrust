import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { verifyUpload } from "../../../../../server/services/verification";

const amount = z.number().int().max(2_147_483_647);

export const POST = defineRoute({
  roles: ["HR"],
  body: z.strictObject({
    ctcTotal: amount.positive(),
    ctcFixed: amount.positive(),
    ctcVariable: amount.nonnegative(),
    roleTitle: z.string().trim().min(1).max(200).optional(),
  }),
  handler: async ({ actor, deps, body, params }) => {
    await verifyUpload(deps.db, actor, String(params.id), body);
    return jsonOk({ status: "VERIFIED" });
  },
});

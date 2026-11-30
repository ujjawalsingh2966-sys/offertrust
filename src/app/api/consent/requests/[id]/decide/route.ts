import { z } from "zod";
import { SHAREABLE_FIELDS } from "../../../../../../server/domain/consent";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { decideConsent } from "../../../../../../server/services/consent";

export const POST = defineRoute({
  roles: ["CANDIDATE"],
  body: z.strictObject({
    decision: z.enum(["APPROVE", "DENY"]),
    offerIds: z.array(z.string().max(64)).max(50).optional(),
    fields: z.array(z.enum(SHAREABLE_FIELDS)).max(SHAREABLE_FIELDS.length).optional(),
  }),
  handler: async ({ actor, body, params, deps }) =>
    jsonOk(await decideConsent(deps.db, actor, String(params.id), body)),
});

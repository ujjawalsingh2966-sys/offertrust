import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { checkOtherOffers } from "../../../../server/services/consent";

export const POST = defineRoute({
  roles: ["HR"],
  body: z.strictObject({ candidateEmail: z.string().trim().email().max(254) }),
  handler: async ({ actor, body, deps }) =>
    jsonOk(await checkOtherOffers(deps.db, actor, body.candidateEmail)),
});

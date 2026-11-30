import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { readSharedOffers } from "../../../../server/services/consent";

export const GET = defineRoute({
  roles: ["HR"],
  handler: async ({ actor, deps }) => jsonOk(await readSharedOffers(deps.db, actor)),
});

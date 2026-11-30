import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { verifyEmailSchema, verifyEmailWithToken } from "../../../../server/services/auth";

export const POST = defineRoute({
  roles: "PUBLIC",
  body: verifyEmailSchema,
  handler: async ({ body, deps }) => jsonOk(await verifyEmailWithToken(deps.db, body.idToken)),
});

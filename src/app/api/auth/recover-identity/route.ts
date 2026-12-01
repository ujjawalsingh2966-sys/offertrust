import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { recoverIdentity, recoverIdentitySchema } from "../../../../server/services/auth";
export const POST = defineRoute({
  roles: "PUBLIC",
  body: recoverIdentitySchema,
  rateLimit: "verificationResend",
  handler: async ({ body, deps }) => jsonOk(await recoverIdentity(deps.db, body)),
});

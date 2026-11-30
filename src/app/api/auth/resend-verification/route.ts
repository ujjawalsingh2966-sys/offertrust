import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { loginSchema, resendVerification } from "../../../../server/services/auth";
export const POST = defineRoute({
  roles: "PUBLIC",
  body: loginSchema,
  rateLimit: "verificationResend",
  handler: async ({ body, deps }) => jsonOk(await resendVerification(deps.db, body)),
});

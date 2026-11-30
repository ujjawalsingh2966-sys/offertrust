import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { register, registerSchema } from "../../../../server/services/auth";

export const POST = defineRoute({
  roles: "PUBLIC",
  body: registerSchema,
  rateLimit: "registerIp",
  handler: async ({ body, deps }) => jsonOk(await register(deps.db, body), 201),
});

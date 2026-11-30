import { defineRoute } from "../../../server/http/define-route";
import { env } from "../../../server/env";
import { getPublicKeyPem } from "../../../server/security/signing";

export const GET = defineRoute({
  roles: "PUBLIC",
  handler: async () => {
    if (!env.SIGNING_PRIVATE_KEY) throw new Error("SIGNING_PRIVATE_KEY is not configured");
    return new Response(getPublicKeyPem(env.SIGNING_PRIVATE_KEY), {
      headers: { "Content-Type": "application/x-pem-file; charset=utf-8" },
    });
  },
});

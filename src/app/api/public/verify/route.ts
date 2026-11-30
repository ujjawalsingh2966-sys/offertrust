import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { publicVerify } from "../../../../server/services/verify";

export const POST = defineRoute({
  roles: "PUBLIC",
  rateLimit: "publicVerifyIp",
  body: z.strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/, "Must be 64 lowercase hex characters"),
    code: z.string().trim().max(40).optional(),
  }),
  handler: async ({ deps, body }) => jsonOk(await publicVerify(deps.db, body)),
});

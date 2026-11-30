import { z } from "zod";
import { OFFER_CODE_PATTERN } from "../../../../server/domain/offer-code";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { publicVerify } from "../../../../server/services/verify";

export const POST = defineRoute({
  roles: "PUBLIC",
  rateLimit: "publicVerifyIp",
  body: z
    .strictObject({
      sha256: z
        .string()
        .regex(/^[0-9a-f]{64}$/, "Must be 64 lowercase hex characters")
        .optional(),
      code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(OFFER_CODE_PATTERN, "Use a valid OT-YYYY-XXXX-XXXX offer code")
        .optional(),
    })
    .refine((input) => Boolean(input.sha256 || input.code), "Enter an offer code or select a PDF"),
  handler: async ({ deps, body }) => jsonOk(await publicVerify(deps.db, body)),
});

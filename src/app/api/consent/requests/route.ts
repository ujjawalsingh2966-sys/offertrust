import { z } from "zod";
import { SHAREABLE_FIELDS } from "../../../../server/domain/consent";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { createConsentRequest, listConsentRequests } from "../../../../server/services/consent";

export const POST = defineRoute({
  roles: ["HR"],
  rateLimit: "consentRequest",
  body: z.strictObject({
    candidateEmail: z.string().trim().email().max(254),
    fields: z.array(z.enum(SHAREABLE_FIELDS)).min(1).max(SHAREABLE_FIELDS.length),
    purpose: z.string().trim().min(20).max(500),
    expiresInDays: z.number().int().min(1).max(14),
  }),
  handler: async ({ actor, body, deps }) =>
    jsonOk(await createConsentRequest(deps.db, actor, body), 201),
});

export const GET = defineRoute({
  roles: ["HR", "CANDIDATE"],
  handler: async ({ actor, deps }) =>
    jsonOk({ requests: await listConsentRequests(deps.db, actor) }),
});

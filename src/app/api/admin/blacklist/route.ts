import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { createEntry } from "../../../../server/services/blacklist";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({
    reportId: z.string(),
    reason: z.string().trim().min(20).max(2000),
    // Only for OFFER reports: which party of the offer is blacklisted (Req 32.2).
    target: z.enum(["ORGANIZATION", "HR_USER", "CANDIDATE_USER"]).optional(),
  }),
  handler: async ({ actor, body, deps }) => jsonOk(await createEntry(deps.db, actor, body), 201),
});

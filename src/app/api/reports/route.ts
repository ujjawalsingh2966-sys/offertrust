import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { createReport, readBodyWithEvidence } from "../../../server/services/fraud";

const schema = z.strictObject({
  subjectType: z.enum(["OFFER", "ORGANIZATION", "HR_USER", "CANDIDATE_USER"]),
  subjectRef: z.string().trim().min(1).max(200),
  category: z.enum([
    "FAKE_OFFER",
    "MISLEADING_INFORMATION",
    "IMPERSONATION",
    "PAYMENT_REQUEST",
    "OTHER",
  ]),
  description: z.string().trim().min(30).max(5000),
});

// JSON or multipart (optional `evidence` file), so no `body` schema: defineRoute would force JSON.
export const POST = defineRoute({
  roles: "ANY_AUTHENTICATED",
  rateLimit: "fraudReport",
  handler: async ({ actor, deps, request }) => {
    const { body, evidence } = await readBodyWithEvidence(request, schema);
    return jsonOk(await createReport(deps.db, actor, body, evidence), 201);
  },
});

import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { fileAppeal } from "../../../server/services/blacklist";
import { readBodyWithEvidence } from "../../../server/services/fraud";

const schema = z.strictObject({
  blacklistEntryId: z.string(),
  explanation: z.string().trim().min(50).max(5000),
});

// JSON or multipart (optional `evidence` file), so no `body` schema: defineRoute would force JSON.
export const POST = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps, request }) => {
    const { body, evidence } = await readBodyWithEvidence(request, schema);
    return jsonOk(await fileAppeal(deps.db, actor, body, evidence), 201);
  },
});

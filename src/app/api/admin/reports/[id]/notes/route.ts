import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../../server/http/define-route";
import { addNote } from "../../../../../../server/services/fraud";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({ note: z.string().trim().min(1).max(5000) }),
  handler: async ({ actor, body, params, deps }) =>
    jsonOk(await addNote(deps.db, actor, String(params.id), body.note), 201),
});

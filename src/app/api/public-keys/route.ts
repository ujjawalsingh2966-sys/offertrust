import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { listSigningKeys } from "../../../server/services/signing-keys";
export const GET = defineRoute({
  roles: "PUBLIC",
  query: z.strictObject({
    id: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  handler: async ({ deps, query }) => jsonOk({ keys: await listSigningKeys(deps.db, query.id) }),
});

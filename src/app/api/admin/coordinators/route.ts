import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { createCoordinator } from "../../../../server/services/user-admin";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  body: z.strictObject({
    fullName: z.string().trim().min(1).max(200),
    email: z.string().trim().max(254).pipe(z.email()),
    password: z.string().max(128),
    institutionId: z.uuid(),
  }),
  handler: async ({ actor, body, deps }) =>
    jsonOk(await createCoordinator(deps.db, actor, body), 201),
});

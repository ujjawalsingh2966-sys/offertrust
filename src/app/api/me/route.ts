import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { profileUpdateSchema, updateProfile } from "../../../server/services/profile";

export const PATCH = defineRoute({
  roles: "ANY_AUTHENTICATED",
  body: profileUpdateSchema,
  handler: async ({ actor, body, deps }) =>
    jsonOk({ profile: await updateProfile(deps.db, actor, body) }),
});

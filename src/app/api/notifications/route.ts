import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { listNotifications } from "../../../server/services/notification";

const page = {
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  query: z.strictObject(page),
  handler: async ({ actor, query, deps }) =>
    jsonOk({ notifications: await listNotifications(deps.db, actor.id, query) }),
});

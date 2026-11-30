import { sql } from "drizzle-orm";
import { defineRoute, jsonOk } from "../../../server/http/define-route";

export const GET = defineRoute({
  roles: "PUBLIC",
  handler: async ({ deps }) => {
    try {
      await deps.db.execute(sql`select 1`);
      return jsonOk({ status: "ok" });
    } catch {
      return Response.json({ status: "unavailable" }, { status: 503 });
    }
  },
});

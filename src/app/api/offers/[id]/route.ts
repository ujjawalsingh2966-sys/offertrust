import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { AppError } from "../../../../server/http/errors";
import { getOffer } from "../../../../server/services/offers";

export const GET = defineRoute({
  roles: ["CANDIDATE", "HR", "COMPANY_ADMIN", "PLATFORM_ADMIN"],
  handler: async ({ actor, params, deps }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success) throw new AppError("NOT_FOUND", "Offer not found");
    return jsonOk({ offer: await getOffer(deps.db, actor, id.data) });
  },
});

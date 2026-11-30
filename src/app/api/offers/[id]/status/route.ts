import { z } from "zod";
import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { AppError } from "../../../../../server/http/errors";
import { changeOfferStatus } from "../../../../../server/services/offers";

export const POST = defineRoute({
  roles: ["CANDIDATE", "HR"],
  body: z.strictObject({
    status: z.enum(["OFFERED", "ACCEPTED", "DECLINED", "WITHDRAWN", "JOINED"]),
    note: z.string().trim().min(1).max(500).optional(),
  }),
  handler: async ({ actor, body, params, deps }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success) throw new AppError("NOT_FOUND", "Offer not found");
    return jsonOk(await changeOfferStatus(deps.db, actor, id.data, body.status, body.note));
  },
});

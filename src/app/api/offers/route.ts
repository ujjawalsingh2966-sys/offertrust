import { z } from "zod";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { issueOffer, listOffers } from "../../../server/services/offers";

const text = (max: number) => z.string().trim().min(1).max(max);
const money = z.number().int().max(Number.MAX_SAFE_INTEGER);

const issueBody = z
  .strictObject({
    candidateEmail: z.email().max(254),
    candidateName: text(200),
    roleTitle: text(200),
    ctcTotal: money.positive(),
    ctcFixed: money.positive(),
    ctcVariable: money.min(0),
    joiningDate: z.iso.date(),
    validUntil: z.iso.date(),
    workLocation: text(200).optional(),
  })
  .refine((b) => b.ctcFixed + b.ctcVariable === b.ctcTotal, {
    path: ["ctcTotal"],
    message: "Fixed plus Variable must equal total CTC",
  });

export const POST = defineRoute({
  roles: ["HR"],
  body: issueBody,
  handler: async ({ actor, body, deps }) => jsonOk(await issueOffer(deps.db, actor, body), 201),
});

export const GET = defineRoute({
  roles: ["CANDIDATE", "HR", "COMPANY_ADMIN", "PLATFORM_ADMIN"],
  query: z.strictObject({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
    lifecycleStatus: z.enum(["OFFERED", "ACCEPTED", "DECLINED", "WITHDRAWN", "JOINED"]).optional(),
    verificationStatus: z
      .enum(["VERIFIED", "PENDING_VERIFICATION", "REJECTED", "EXPIRED"])
      .optional(),
  }),
  handler: async ({ actor, query, deps }) =>
    jsonOk({ offers: await listOffers(deps.db, actor, query) }),
});

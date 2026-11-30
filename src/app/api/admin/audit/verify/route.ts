import { defineRoute, jsonOk } from "../../../../../server/http/define-route";
import { appendAudit, verifyAuditChain } from "../../../../../server/services/audit";

export const POST = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ deps, actor }) => {
    const result = await verifyAuditChain(deps.db);
    await appendAudit(deps.db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "audit.verify_run",
      targetType: "audit_chain",
      metadata: { ok: result.ok, ...(result.ok ? {} : { brokenSeq: result.brokenSeq }) },
    });
    return jsonOk(result);
  },
});

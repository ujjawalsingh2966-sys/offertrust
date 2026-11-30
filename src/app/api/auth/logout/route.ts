import { appendAudit } from "../../../../server/services/audit";
import { defineRoute, jsonOk, readCookie } from "../../../../server/http/define-route";
import { cookieName, deleteSession } from "../../../../server/services/session";

export const POST = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, deps, request }) => {
    const prod = process.env.NODE_ENV === "production";
    const name = cookieName(prod);
    const token = readCookie(request, name);
    if (token) await deleteSession(deps.db, token);
    await appendAudit(deps.db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "LOGOUT",
      targetType: "user",
      targetId: actor.id,
    });
    const res = jsonOk({ ok: true });
    res.headers.append(
      "Set-Cookie",
      `${name}=; Path=/; Expires=${new Date(0).toUTCString()}; Max-Age=0; HttpOnly; SameSite=Lax${prod ? "; Secure" : ""}`,
    );
    return res;
  },
});

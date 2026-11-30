import { defineRoute, jsonOk } from "../../../../server/http/define-route";
import { login, loginSchema } from "../../../../server/services/auth";
import { cookieName, sessionCookieOptions } from "../../../../server/services/session";

export const POST = defineRoute({
  roles: "PUBLIC",
  body: loginSchema,
  rateLimit: "loginIp",
  handler: async ({ body, deps }) => {
    const { token, expiresAt, user } = await login(deps.db, body);
    const o = sessionCookieOptions(expiresAt);
    const cookie = [
      `${cookieName(process.env.NODE_ENV === "production")}=${token}`,
      `Path=${o.path}`,
      `Expires=${o.expires.toUTCString()}`,
      "HttpOnly",
      "SameSite=Lax",
      ...(o.secure ? ["Secure"] : []),
    ].join("; ");
    const res = jsonOk({ user });
    res.headers.append("Set-Cookie", cookie);
    return res;
  },
});

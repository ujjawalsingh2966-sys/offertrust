import { timingSafeEqual } from "node:crypto";
import { AppError } from "../http/errors";

/** A browser session, including an admin session, never authorizes scheduled maintenance. */
export function assertCronRequest(request: Request, secret = process.env.CRON_SECRET): void {
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new AppError("UNAUTHENTICATED", "Cron authorization required");
  }
}

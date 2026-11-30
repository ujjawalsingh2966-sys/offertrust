import { AppError } from "../http/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed path id is "not found", not a database error. */
export function requireUuid(id: unknown, what = "Resource"): string {
  if (typeof id !== "string" || !UUID.test(id))
    throw new AppError("NOT_FOUND", `${what} not found`);
  return id;
}

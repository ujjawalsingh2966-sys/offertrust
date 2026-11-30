export const ORIGIN = "http://localhost:3000";

/** Calls an exported route handler like Next would: same-origin POSTs by default. */
export const call = (
  handler: (r: Request) => Promise<Response>,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) =>
  handler(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

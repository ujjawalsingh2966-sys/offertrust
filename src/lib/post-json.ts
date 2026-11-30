export type ApiResult<T = unknown> =
  { ok: true; data: T } | { ok: false; message: string; fields: Record<string, string> };

/** POSTs JSON and normalises the API's `{ error: { message, details: { fields } } }` shape. */
export async function postJson<T = unknown>(
  url: string,
  body: unknown,
  method: "POST" | "PATCH" = "POST",
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; details?: { fields?: Record<string, string> } };
    };
    if (res.ok) return { ok: true, data: json as T };
    return {
      ok: false,
      message: json.error?.message ?? "Something went wrong. Please try again.",
      fields: json.error?.details?.fields ?? {},
    };
  } catch {
    return { ok: false, message: "Could not reach the server. Check your connection.", fields: {} };
  }
}

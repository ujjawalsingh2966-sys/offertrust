import { resolveTxt } from "node:dns/promises";
export type TxtLookup = (domain: string) => Promise<string[][]>;
export type DnsResult = "FOUND" | "NOT_FOUND" | "ERROR";

/** DNS is advisory evidence; only an exact token match counts as domain ownership. */
export async function checkDnsToken(
  domain: string,
  token: string,
  lookup: TxtLookup = resolveTxt,
  timeoutMs = 5000,
): Promise<DnsResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      lookup(domain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("DNS timeout")), timeoutMs);
      }),
    ]);
    return records.some((parts) => parts.join("") === `offertrust-verification=${token}`)
      ? "FOUND"
      : "NOT_FOUND";
  } catch (error) {
    return ["ENODATA", "ENOTFOUND"].includes((error as { code?: string })?.code ?? "")
      ? "NOT_FOUND"
      : "ERROR";
  } finally {
    clearTimeout(timer);
  }
}

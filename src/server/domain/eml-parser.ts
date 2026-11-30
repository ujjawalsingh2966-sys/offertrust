// RFC 5322 .eml header parser and sender-domain mismatch detector. Pure, no I/O.

export type EmlHeaders = {
  from: string | null;
  replyTo: string | null;
  returnPath: string | null;
  received: string[];
};

const EMAIL_IN_HEADER_RE = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i;

function extractDomain(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const m = EMAIL_IN_HEADER_RE.exec(headerValue);
  return m ? m[1].toLowerCase() : null;
}

/** Parses key routing headers from raw RFC 5322 .eml text (handles folded header lines). */
export function parseEmlHeaders(rawEml: string): EmlHeaders {
  const headerBlock = rawEml.split(/\r?\n\r?\n/, 1)[0] ?? "";
  // Unfold RFC 5322 continuation lines starting with whitespace.
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const lines = unfolded.split(/\r?\n/);

  let from: string | null = null;
  let replyTo: string | null = null;
  let returnPath: string | null = null;
  const received: string[] = [];

  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === "from" && from === null) from = val;
    else if (key === "reply-to" && replyTo === null) replyTo = val;
    else if (key === "return-path" && returnPath === null) returnPath = val;
    else if (key === "received") received.push(val);
  }

  return { from, replyTo, returnPath, received };
}

/** Returns true if Reply-To or Return-Path domain differs from the From header domain. */
export function detectEmlDomainMismatch(rawEml: string): boolean {
  const headers = parseEmlHeaders(rawEml);
  const fromDomain = extractDomain(headers.from);
  if (!fromDomain) return false;

  const replyDomain = extractDomain(headers.replyTo);
  if (replyDomain && replyDomain !== fromDomain) return true;

  const returnDomain = extractDomain(headers.returnPath);
  if (returnDomain && returnDomain !== fromDomain) return true;

  return false;
}

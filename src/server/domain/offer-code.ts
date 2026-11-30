// Crockford Base32: 0-9 and A-Z without I, L, O, U.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const OFFER_CODE_PATTERN = /^OT-\d{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

export function generateOfferCode(year: number): string {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError("year must be a four-digit integer");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  // 256 is a multiple of 32, so `% 32` introduces no bias.
  const chars = Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
  return `OT-${year}-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

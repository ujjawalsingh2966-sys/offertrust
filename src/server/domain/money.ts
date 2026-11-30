const UNIT_EXPONENT: Record<string, number> = {
  lpa: 5,
  lakh: 5,
  lakhs: 5,
  lac: 5,
  lacs: 5,
  cr: 7,
  crore: 7,
  crores: 7,
};

// "₹12,50,000": last three digits, then groups of two.
export function formatIndianRupees(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("amount must be a non-negative safe integer");
  }
  const digits = String(amount);
  const head = digits.slice(0, -3);
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+$)/g, ",")},${digits.slice(-3)}` : digits;
  return `₹${grouped}`;
}

const AMOUNT =
  /^(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*)(?:\.(\d+))?\s*(lpa|lakhs?|lacs?|crores?|cr)?(?:\s*(?:per\s+annum|p\.?a\.?))?$/i;

// Returns integer rupees, or null when the text is not an exact, safe-integer amount.
export function parseIndianRupees(text: string): number | null {
  const m = AMOUNT.exec(text.trim());
  if (!m) return null;
  const [, whole, fraction = "", unit] = m;
  const exponent = unit ? UNIT_EXPONENT[unit.toLowerCase()] : 0;
  // BigInt avoids float error (12.5 * 100000) and overflow before the safe-integer check.
  const scaled = BigInt(whole.replace(/,/g, "") + fraction) * 10n ** BigInt(exponent);
  const divisor = 10n ** BigInt(fraction.length);
  if (scaled % divisor !== 0n) return null;
  const rupees = scaled / divisor;
  return rupees <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(rupees) : null;
}

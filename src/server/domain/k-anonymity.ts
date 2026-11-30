// k-anonymity suppression for compensation statistics (Requirements 35.3, 35.4, 35.8).
// CTC values are whole rupees; one lakh = 100,000.

export type Band = "below5L" | "5to10L" | "10to20L" | "20LPlus";

export type GroupStats = { median: number; bands: Record<Band, number> };

const LAKH = 100_000;
export const MIN_K = 3;

function median(sorted: number[]): number {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function suppressSmallGroups<K extends string>(
  groups: Record<K, { ctcs: number[] }>,
  k: number,
): Record<K, GroupStats | "NOT_ENOUGH_DATA"> {
  if (!Number.isInteger(k) || k < MIN_K) throw new RangeError(`k must be an integer >= ${MIN_K}`);
  const out = {} as Record<K, GroupStats | "NOT_ENOUGH_DATA">;
  for (const key of Object.keys(groups) as K[]) {
    const ctcs = groups[key].ctcs;
    if (ctcs.length < k) {
      out[key] = "NOT_ENOUGH_DATA";
      continue;
    }
    const bands: Record<Band, number> = { below5L: 0, "5to10L": 0, "10to20L": 0, "20LPlus": 0 };
    for (const c of ctcs) {
      bands[
        c < 5 * LAKH ? "below5L" : c < 10 * LAKH ? "5to10L" : c < 20 * LAKH ? "10to20L" : "20LPlus"
      ]++;
    }
    out[key] = { median: median([...ctcs].sort((a, b) => a - b)), bands };
  }
  return out;
}

// Landed-cost formula, per the BRD's "Data model" section:
//
//   L = r + f + r * (g / 100) - r * (c / 365) * d
//
// r: the quoted rate per unit (Quote.ratePaise).
// f: freight per unit -- zero when freightBasis is DELIVERED or
//    FOR_DESTINATION (freight is already priced into r), otherwise
//    freightAmountPaise / quantity.
// g: GST percentage (Quote.gstBasisPoints / 100, since gstBasisPoints
//    1800 means 18.00%).
// d: payment-terms days (Quote.paymentTermsDays).
// c: a configurable annual cost of capital, defaulting to 0.14 per the
//    BRD's open-questions table ("What annual cost of capital should the
//    landed-cost credit term use? -- 0.14, in config"). The credit term is
//    what lets a higher nominal rate at 30-day terms be compared honestly
//    against a lower rate against advance payment.
//
// This is computed here in code, never by a model: the BRD's agent table
// is explicit that NormaliseAgent "extracts and flags only, and never
// produces the number." A rounding bug in this one formula would be a
// small bug with an outsized cost, since the comparison board is the one
// screen a buyer is asked to trust most (BRD, NFR-7 note).

export const DEFAULT_ANNUAL_COST_OF_CAPITAL = 0.14;

/**
 * The annual cost-of-capital rate `c`, read from config (env) with the
 * BRD's own default. Kept out of code per the BRD's instruction to "store
 * c in config, not in code."
 */
export function annualCostOfCapital(): number {
  const raw = process.env.LANDED_COST_ANNUAL_CAPITAL_RATE;
  if (raw !== undefined) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return DEFAULT_ANNUAL_COST_OF_CAPITAL;
}

export type FreightBasis = "EX_WORKS" | "FOR_DESTINATION" | "DELIVERED";

export interface LandedCostQuoteInput {
  ratePaise: number;
  freightAmountPaise: number;
  freightBasis: FreightBasis;
  paymentTermsDays: number;
  gstBasisPoints: number;
}

/**
 * Per-unit landed cost in paise, rounded to the nearest paisa. `quantity`
 * is the RFQ spec card's quantity (same unit as the quote's rateUom) --
 * required because freight is quoted as a lump sum but the formula and the
 * comparison board work per unit.
 */
export function computeLandedCostPaise(
  quote: LandedCostQuoteInput,
  quantity: number
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("computeLandedCostPaise: quantity must be a positive number");
  }

  const r = quote.ratePaise;
  const f =
    quote.freightBasis === "DELIVERED" || quote.freightBasis === "FOR_DESTINATION"
      ? 0
      : quote.freightAmountPaise / quantity;
  const g = quote.gstBasisPoints / 100; // e.g. 1800 -> 18 (percent)
  const c = annualCostOfCapital();
  const d = quote.paymentTermsDays;

  const landed = r + f + (r * g) / 100 - r * (c / 365) * d;
  return Math.round(landed);
}

/**
 * Ranks a set of { id, quote } pairs by landed cost (ascending -- lowest
 * first) and marks the lowest. Quotes with no landed cost computable
 * (e.g. missing quantity) are not expected here; callers should only pass
 * rows that have an ACTIVE/ACCEPTED quote.
 */
export function rankByLandedCost<T extends { landedCostPaise: number }>(
  rows: T[]
): (T & { isLowestLandedCost: boolean })[] {
  if (rows.length === 0) return [];
  const lowest = Math.min(...rows.map((r) => r.landedCostPaise));
  return rows.map((r) => ({ ...r, isLowestLandedCost: r.landedCostPaise === lowest }));
}

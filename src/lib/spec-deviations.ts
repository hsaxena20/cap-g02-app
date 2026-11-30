// FR-B8's second half: "Any quote deviating from the spec card is
// flagged against the field that differs." Computed in code from the
// supplier's own stated numbers (Quote.quotedGsm/quotedQuantity) against
// the buyer's own stated numbers (the RFQ's spec card) -- never inferred
// by a model. A quote that leaves these fields null is taken to match the
// spec card, which is the common case (the supplier is quoting exactly
// what was asked for).

import type { NormalisedSpecCard } from "./agents/spec-card";

export type SpecDeviationField = "gsm" | "quantity";

export interface SpecDeviationQuoteInput {
  quotedGsm: number | null;
  quotedQuantity: number | null;
}

/**
 * Returns the spec-card fields this quote deviates on, in a fixed order.
 * A field is only ever flagged when BOTH the buyer stated a value for it
 * AND the supplier stated a different one for their quote -- an assumed
 * or unstated field on either side is not a deviation, just a gap.
 */
export function computeSpecDeviations(
  quote: SpecDeviationQuoteInput,
  specCard: Pick<NormalisedSpecCard, "gsm" | "quantity">
): SpecDeviationField[] {
  const deviations: SpecDeviationField[] = [];

  if (
    quote.quotedGsm !== null &&
    specCard.gsm?.value !== null &&
    specCard.gsm?.value !== undefined &&
    quote.quotedGsm !== specCard.gsm.value
  ) {
    deviations.push("gsm");
  }

  if (
    quote.quotedQuantity !== null &&
    specCard.quantity?.value !== null &&
    specCard.quantity?.value !== undefined &&
    quote.quotedQuantity !== specCard.quantity.value
  ) {
    deviations.push("quantity");
  }

  return deviations;
}

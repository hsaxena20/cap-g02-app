import { describe, expect, it } from "vitest";
import { computeSpecDeviations } from "./spec-deviations";

const SPEC_CARD = {
  gsm: { value: 90, assumed: false },
  quantity: { value: 500, assumed: false, uom: "KG" as const },
};

describe("computeSpecDeviations (FR-B8)", () => {
  it("flags nothing when the quote states no deviation (both fields null)", () => {
    expect(computeSpecDeviations({ quotedGsm: null, quotedQuantity: null }, SPEC_CARD)).toEqual([]);
  });

  it("flags nothing when the quote's stated values match the spec card exactly", () => {
    expect(computeSpecDeviations({ quotedGsm: 90, quotedQuantity: 500 }, SPEC_CARD)).toEqual([]);
  });

  it("flags gsm when the supplier states a different gsm", () => {
    expect(computeSpecDeviations({ quotedGsm: 80, quotedQuantity: null }, SPEC_CARD)).toEqual(["gsm"]);
  });

  it("flags quantity when the supplier states a different quantity", () => {
    expect(computeSpecDeviations({ quotedGsm: null, quotedQuantity: 450 }, SPEC_CARD)).toEqual(["quantity"]);
  });

  it("flags both when both differ", () => {
    expect(computeSpecDeviations({ quotedGsm: 80, quotedQuantity: 450 }, SPEC_CARD)).toEqual([
      "gsm",
      "quantity",
    ]);
  });

  it("does not flag a field the buyer never stated (gsm assumed/null on the spec card)", () => {
    const specCardNoGsm = { gsm: { value: null, assumed: true }, quantity: SPEC_CARD.quantity };
    expect(computeSpecDeviations({ quotedGsm: 80, quotedQuantity: null }, specCardNoGsm)).toEqual([]);
  });
});

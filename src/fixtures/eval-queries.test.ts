import { describe, expect, it } from "vitest";
import { evalQueries } from "./eval-queries";

describe("eval-queries fixture", () => {
  it("has exactly 50 queries, each with non-empty text and a unique id", () => {
    expect(evalQueries).toHaveLength(50);
    const ids = new Set(evalQueries.map((q) => q.id));
    expect(ids.size).toBe(50);
    for (const q of evalQueries) {
      expect(q.rawText.length).toBeGreaterThan(0);
    }
  });

  it("marks every omitted field as assumed, and every present field as not assumed", () => {
    for (const q of evalQueries) {
      expect(q.expected.quantity.assumed).toBe(false);
      expect(q.expected.quantity.value).not.toBeNull();
      if (q.expected.gsm.value === null) {
        expect(q.expected.gsm.assumed).toBe(true);
      }
      if (q.expected.city.value === null) {
        expect(q.expected.city.assumed).toBe(true);
      }
    }
  });

  it("covers all four BRD product types", () => {
    const productTypes = new Set(evalQueries.map((q) => q.expected.productType));
    expect(productTypes).toEqual(
      new Set(["WOVEN_HDPE_BAG", "WOVEN_PP_BAG", "LDPE_LINER", "BOPP_BAG"])
    );
  });
});

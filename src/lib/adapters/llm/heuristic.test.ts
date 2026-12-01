import { describe, expect, it } from "vitest";
import { createHeuristicLlmAdapter } from "./heuristic";

const BASE_INPUT = {
  specCard: {
    productType: "WOVEN_HDPE_BAG",
    quantity: { value: 1000, uom: "KG", assumed: false },
    gsm: { value: 80, assumed: false },
    city: { value: null, assumed: true },
  },
};

describe("HeuristicLlmAdapter -- MatchAgentOutput", () => {
  it("does not penalise a supplier with no track record yet", async () => {
    const adapter = createHeuristicLlmAdapter();
    const candidates = [
      { supplierId: "new-supplier", businessName: "New Co", city: "Indore", productTypes: ["WOVEN_HDPE_BAG"], minOrderQty: 100 },
      {
        supplierId: "disputed-supplier",
        businessName: "Risky Co",
        city: "Indore",
        productTypes: ["WOVEN_HDPE_BAG"],
        minOrderQty: 100,
        trackRecord: { disputeRate: 0.4, medianResponseHours: 10, orderCount: 5 },
      },
    ];

    const result = await adapter.complete({
      messages: [{ role: "user", content: JSON.stringify({ ...BASE_INPUT, candidates }) }],
      responseSchema: { type: "object" },
      schemaName: "MatchAgentOutput",
    });

    const shortlist = (result.parsed as { shortlist: { supplierId: string }[] }).shortlist;
    // Same MOQ and city, so without a track-record nudge they'd tie; the
    // supplier with no history (no penalty applied) should rank at or
    // above the one with a real dispute history, never below it.
    const newIdx = shortlist.findIndex((s) => s.supplierId === "new-supplier");
    const disputedIdx = shortlist.findIndex((s) => s.supplierId === "disputed-supplier");
    expect(newIdx).toBeGreaterThanOrEqual(0);
    expect(newIdx).toBeLessThanOrEqual(disputedIdx);
  });

  it("prefers a lower dispute rate as a tie-breaker and names it in the rank reason", async () => {
    const adapter = createHeuristicLlmAdapter();
    const candidates = [
      {
        supplierId: "clean",
        businessName: "Clean Co",
        city: "Indore",
        productTypes: ["WOVEN_HDPE_BAG"],
        minOrderQty: 100,
        trackRecord: { disputeRate: 0, medianResponseHours: 4, orderCount: 6 },
      },
      {
        supplierId: "disputed",
        businessName: "Disputed Co",
        city: "Indore",
        productTypes: ["WOVEN_HDPE_BAG"],
        minOrderQty: 100,
        trackRecord: { disputeRate: 0.5, medianResponseHours: 4, orderCount: 6 },
      },
    ];

    const result = await adapter.complete({
      messages: [{ role: "user", content: JSON.stringify({ ...BASE_INPUT, candidates }) }],
      responseSchema: { type: "object" },
      schemaName: "MatchAgentOutput",
    });

    const shortlist = (result.parsed as { shortlist: { supplierId: string; rankReason: string }[] }).shortlist;
    const cleanIdx = shortlist.findIndex((s) => s.supplierId === "clean");
    const disputedIdx = shortlist.findIndex((s) => s.supplierId === "disputed");
    expect(cleanIdx).toBeLessThan(disputedIdx);
    expect(shortlist.find((s) => s.supplierId === "clean")?.rankReason).toMatch(/dispute rate/);
  });
});

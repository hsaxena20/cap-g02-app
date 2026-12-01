import { describe, expect, it } from "vitest";
import { fakeLlmAdapter } from "@/lib/adapters/llm/fake";
import { createMatchAgentHandler } from "./match-agent";
import type { NormalisedSpecCard } from "./spec-card";

const CTX = { rfqId: "rfq-1", actorUserId: "buyer-1", actorRole: "BUYER" as const };
const SPEC_CARD: NormalisedSpecCard = {
  productType: "WOVEN_HDPE_BAG",
  quantity: { value: 1000, uom: "KG", assumed: false },
  gsm: { value: 80, assumed: false },
  city: { value: "Indore", assumed: false },
};

describe("MatchAgent", () => {
  it("always requires a gate (buyer must approve the shortlist)", async () => {
    const llm = fakeLlmAdapter(() => ({ shortlist: [] }));
    const handler = createMatchAgentHandler();
    const result = await handler({ specCard: SPEC_CARD, candidates: [] }, { llm, ...CTX });
    expect(result.gateRequired).toBe(true);
  });

  it("drops any supplierId the model invents that wasn't in the candidate list", async () => {
    const candidates = [
      { supplierId: "s1", businessName: "A", city: "Indore", productTypes: ["WOVEN_HDPE_BAG"], minOrderQty: 100 },
    ];
    const llm = fakeLlmAdapter(() => ({
      shortlist: [
        { supplierId: "s1", rankReason: "good fit" },
        { supplierId: "s-made-up", rankReason: "the model invented this one" },
      ],
    }));
    const handler = createMatchAgentHandler();
    const result = await handler({ specCard: SPEC_CARD, candidates }, { llm, ...CTX });

    expect(result.output.shortlist).toEqual([{ supplierId: "s1", rankReason: "good fit" }]);
  });

  it("passes a candidate's trackRecord through to the model, when one is present", async () => {
    const candidates = [
      {
        supplierId: "s1",
        businessName: "A",
        city: "Indore",
        productTypes: ["WOVEN_HDPE_BAG"],
        minOrderQty: 100,
        trackRecord: { disputeRate: 0.1, medianResponseHours: 6, orderCount: 4 },
      },
      { supplierId: "s2", businessName: "B", city: "Indore", productTypes: ["WOVEN_HDPE_BAG"], minOrderQty: 100 },
    ];
    let seenInput: unknown;
    const llm = fakeLlmAdapter((input) => {
      seenInput = JSON.parse(input.messages[1].content);
      return { shortlist: [] };
    });
    const handler = createMatchAgentHandler();
    await handler({ specCard: SPEC_CARD, candidates }, { llm, ...CTX });

    expect((seenInput as { candidates: typeof candidates }).candidates[0].trackRecord).toEqual({
      disputeRate: 0.1,
      medianResponseHours: 6,
      orderCount: 4,
    });
    // s2 has no history yet -- that's an absent field, not a zeroed-out one.
    expect((seenInput as { candidates: typeof candidates }).candidates[1].trackRecord).toBeUndefined();
  });
});

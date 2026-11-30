import { describe, expect, it } from "vitest";
import { fakeLlmAdapter } from "@/lib/adapters/llm/fake";
import { createRequirementAgentHandler } from "./requirement-agent";
import type { NormalisedSpecCard } from "./spec-card";

const CTX = { rfqId: "rfq-1", actorUserId: "buyer-1", actorRole: "BUYER" as const };

describe("RequirementAgent", () => {
  it("computes readyToPublish from the spec card, ignoring whatever the model might have claimed", async () => {
    const incomplete: NormalisedSpecCard = {
      productType: "WOVEN_HDPE_BAG",
      quantity: { value: 500, uom: "KG", assumed: false },
      gsm: { value: null, assumed: true },
      city: { value: null, assumed: true },
    };
    const llm = fakeLlmAdapter(() => ({
      summary: "500 kg of HDPE woven bags.",
      clarifyingQuestions: ["What GSM do you need?", "Where should this be delivered?"],
    }));
    const handler = createRequirementAgentHandler();

    const result = await handler(
      { rawText: "500 kg hdpe bags chahiye", normalised: incomplete },
      { llm, ...CTX }
    );

    expect(result.output.readyToPublish).toBe(false);
    expect(result.output.clarifyingQuestions).toHaveLength(2);
    expect(result.gateRequired).toBe(false);
  });

  it("marks readyToPublish true once every field is confirmed", async () => {
    const complete: NormalisedSpecCard = {
      productType: "BOPP_BAG",
      quantity: { value: 1000, uom: "PIECES", assumed: false },
      gsm: { value: 80, assumed: false },
      city: { value: "Indore", assumed: false },
    };
    const llm = fakeLlmAdapter(() => ({
      summary: "1000 pieces of BOPP bags, 80 GSM, delivered to Indore.",
      clarifyingQuestions: [],
    }));
    const handler = createRequirementAgentHandler();

    const result = await handler(
      { rawText: "...", normalised: complete },
      { llm, ...CTX }
    );

    expect(result.output.readyToPublish).toBe(true);
    expect(result.output.clarifyingQuestions).toEqual([]);
  });
});

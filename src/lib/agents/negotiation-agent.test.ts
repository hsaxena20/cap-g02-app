import { describe, expect, it } from "vitest";
import { fakeLlmAdapter } from "@/lib/adapters/llm/fake";
import { createNegotiationAgentHandler } from "./negotiation-agent";

const CTX = { rfqId: "rfq-1", actorUserId: "buyer-1", actorRole: "BUYER" as const };

describe("NegotiationAgent", () => {
  it("always requires a gate, and passes the model's draft through unchanged", async () => {
    const llm = fakeLlmAdapter(() => ({
      draftMessage: "Could you do ₹2/kg less if we commit to 3 months?",
      suggestedCounterRatePaise: 9800,
    }));
    const handler = createNegotiationAgentHandler();

    const result = await handler(
      { latestQuoteSummary: "₹100/kg, freight extra, 30 days credit", buyerGoal: "lower the rate" },
      { llm, ...CTX }
    );

    expect(result.gateRequired).toBe(true);
    expect(result.output.draftMessage).toMatch(/2\/kg/);
    expect(result.output.suggestedCounterRatePaise).toBe(9800);
  });

  it("allows no counter rate when the buyer's goal isn't about price", async () => {
    const llm = fakeLlmAdapter(() => ({
      draftMessage: "Can you include freight in the quoted rate instead of billing separately?",
      suggestedCounterRatePaise: null,
    }));
    const handler = createNegotiationAgentHandler();

    const result = await handler(
      { latestQuoteSummary: "₹100/kg, freight extra", buyerGoal: "get freight included" },
      { llm, ...CTX }
    );

    expect(result.output.suggestedCounterRatePaise).toBeNull();
  });
});

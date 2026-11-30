import { describe, expect, it } from "vitest";
import { fakeLlmAdapter } from "@/lib/adapters/llm/fake";
import { createQuoteComposerAgentHandler } from "./quote-composer-agent";

const CTX = { rfqId: "rfq-1", actorUserId: "supplier-1", actorRole: "SUPPLIER" as const };
const INPUT = {
  ratePaise: 10_500,
  rateUom: "KG",
  freightAmountPaise: 250_000,
  freightBasis: "FOR_DESTINATION",
  paymentTermsDays: 30,
  gstBasisPoints: 1800,
};

describe("QuoteComposerAgent", () => {
  it("always requires a gate and passes through a draft whose echoed numbers match the input", async () => {
    const llm = fakeLlmAdapter(() => ({
      draftMessage: "₹105/kg, freight ₹2,500 extra (FOR destination), 18% GST, 30 days credit.",
      echoedRatePaise: INPUT.ratePaise,
      echoedFreightAmountPaise: INPUT.freightAmountPaise,
    }));
    const handler = createQuoteComposerAgentHandler();

    const result = await handler(INPUT, { llm, ...CTX });

    expect(result.gateRequired).toBe(true);
    expect(result.output.draftMessage).toMatch(/105\/kg/);
  });

  it("refuses the draft if the model's echoed rate doesn't match the supplier's own input", async () => {
    const llm = fakeLlmAdapter(() => ({
      draftMessage: "A great deal at ₹100/kg!",
      echoedRatePaise: 10_000, // altered -- supplier actually entered 10,500
      echoedFreightAmountPaise: INPUT.freightAmountPaise,
    }));
    const handler = createQuoteComposerAgentHandler();

    await expect(handler(INPUT, { llm, ...CTX })).rejects.toThrow(/did not match/);
  });

  it("refuses the draft if the model's echoed freight doesn't match", async () => {
    const llm = fakeLlmAdapter(() => ({
      draftMessage: "...",
      echoedRatePaise: INPUT.ratePaise,
      echoedFreightAmountPaise: 0, // altered
    }));
    const handler = createQuoteComposerAgentHandler();

    await expect(handler(INPUT, { llm, ...CTX })).rejects.toThrow(/did not match/);
  });
});

import type { AgentHandler } from "@/lib/adapters/agent/types";

export interface NegotiationAgentInput {
  /** Plain-language summary of the latest quote on the table (rate, freight, terms). */
  latestQuoteSummary: string;
  /** What the buyer is trying to get, in their own words (e.g. "try to get freight included, or 15 extra days credit"). */
  buyerGoal: string;
}

export interface NegotiationAgentOutput {
  /** A draft message FOR THE BUYER TO REVIEW AND SEND -- never sent automatically. */
  draftMessage: string;
  /** A suggested counter rate, purely advisory -- the buyer decides the real number, this agent never posts it anywhere. */
  suggestedCounterRatePaise: number | null;
}

const SCHEMA = {
  type: "object",
  properties: {
    draftMessage: { type: "string" },
    suggestedCounterRatePaise: { type: ["number", "null"] },
  },
  required: ["draftMessage", "suggestedCounterRatePaise"],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT = `You draft a counter-offer message for a buyer to send to a supplier, based on the latest quote and what the buyer wants out of the negotiation.

Write draftMessage as the buyer's own message (first person, polite, specific -- reference the actual numbers in the quote). You may suggest a counter rate in suggestedCounterRatePaise if the buyer's goal implies one, but this is only a suggestion the buyer will see before deciding -- it is never sent or acted on by itself, so make clear in the message tone that it's a proposal, not a demand.

You are drafting the buyer's words, not negotiating on your own authority: never claim in the message that an agreement is already final, and never imply the supplier must accept.`;

/**
 * NegotiationAgent -- every output here is a draft, matching the
 * Message model's own draftedByAgent/approvedByUserId fields: this
 * agent's draftMessage can only ever become a real Message row once a
 * human sets approvedByUserId. AgentRun.gateRequired is always true.
 */
export function createNegotiationAgentHandler(): AgentHandler<
  NegotiationAgentInput,
  NegotiationAgentOutput
> {
  return async (input, ctx) => {
    const result = await ctx.llm.complete<NegotiationAgentOutput>({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify(input) },
      ],
      responseSchema: SCHEMA,
      schemaName: "NegotiationAgentOutput",
    });

    return {
      output: result.parsed,
      model: result.model,
      gateRequired: true, // drafted outbound message -- a human must approve before it is ever sent
    };
  };
}

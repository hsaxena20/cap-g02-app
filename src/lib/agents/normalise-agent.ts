import type { AgentHandler } from "@/lib/adapters/agent/types";
import { NORMALISED_SPEC_CARD_SCHEMA, type NormalisedSpecCard } from "./spec-card";

export interface NormaliseAgentInput {
  rawText: string;
}

const SYSTEM_PROMPT = `You turn a buyer's free-text requirement message (often a mix of Hindi and English, "Hinglish") into a structured flexible-packaging spec card.

Rules:
- If a field is stated or can be confidently inferred from the text, set it with assumed: false.
- If a field is missing or genuinely ambiguous, set its value to null and assumed: true. Never invent a confident-looking number or city for a field the buyer did not give you -- a wrong guess is worse than an honest "not stated."
- productType must be one of WOVEN_HDPE_BAG, WOVEN_PP_BAG, LDPE_LINER, BOPP_BAG. If the text is ambiguous between two, pick the more commonly meant one and still mark it assumed: false only if the text clearly names a material; otherwise pick the closest match and this field may still need a human to confirm via a clarifying question (that is RequirementAgent's job, not yours).`;

/**
 * NormaliseAgent -- turns raw buyer text into the spec-card shape every
 * other agent and the Rfq.specCard column expect. This is the agent the
 * BRD's 50-query evaluation fixture (src/fixtures/eval-queries.ts) is built
 * to score.
 */
export function createNormaliseAgentHandler(): AgentHandler<
  NormaliseAgentInput,
  NormalisedSpecCard
> {
  return async (input, ctx) => {
    const result = await ctx.llm.complete<NormalisedSpecCard>({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: input.rawText },
      ],
      responseSchema: NORMALISED_SPEC_CARD_SCHEMA,
      schemaName: "NormalisedSpecCard",
    });

    return {
      output: result.parsed,
      model: result.model,
      gateRequired: false, // a parse, not an action on anyone's behalf
    };
  };
}

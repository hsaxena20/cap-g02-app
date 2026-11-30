import type { AgentHandler } from "@/lib/adapters/agent/types";
import { isSpecCardComplete, type NormalisedSpecCard } from "./spec-card";

export interface RequirementAgentInput {
  rawText: string;
  normalised: NormalisedSpecCard;
}

export interface RequirementAgentOutput {
  /** A plain-language restatement of the requirement, for the buyer to confirm before it becomes an RFQ. */
  summary: string;
  /** One question per field still marked assumed, in the buyer's own terms -- never a generic "please provide more details." */
  clarifyingQuestions: string[];
  /** Computed here, not taken from the model: true only once every spec-card field is confirmed. */
  readyToPublish: boolean;
}

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    clarifyingQuestions: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "clarifyingQuestions"],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT = `You help a buyer turn their requirement into a clear RFQ summary.

You are given their original message and the spec card NormaliseAgent already extracted from it. Write:
1. summary: a short, friendly restatement of what they're asking for, in plain language, using only what the spec card actually confirms (do not restate an assumed/null field as if it were given).
2. clarifyingQuestions: one specific question for each spec-card field still marked assumed -- phrase it the way a helpful sourcing assistant would ask a supplier contact, not a form validation error. If every field is confirmed, return an empty array.

Never invent a number or a city that isn't in the spec card, and never decide which supplier to approach -- that is a different step.`;

/**
 * RequirementAgent -- the buyer-facing drafting step between raw text and a
 * publishable RFQ. readyToPublish is deliberately NOT trusted from the
 * model's own JSON: it's a simple, auditable function of the spec card
 * (isSpecCardComplete), so a model that's overconfident about having asked
 * enough questions can never mark an incomplete RFQ ready on its own say-so.
 */
export function createRequirementAgentHandler(): AgentHandler<
  RequirementAgentInput,
  RequirementAgentOutput
> {
  return async (input, ctx) => {
    const result = await ctx.llm.complete<{ summary: string; clarifyingQuestions: string[] }>({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: JSON.stringify({ rawText: input.rawText, specCard: input.normalised }),
        },
      ],
      responseSchema: SCHEMA,
      schemaName: "RequirementAgentOutput",
    });

    return {
      output: {
        summary: result.parsed.summary,
        clarifyingQuestions: result.parsed.clarifyingQuestions,
        readyToPublish: isSpecCardComplete(input.normalised),
      },
      model: result.model,
      gateRequired: false, // drafts text back to the buyer themselves; nothing goes to a third party yet
    };
  };
}

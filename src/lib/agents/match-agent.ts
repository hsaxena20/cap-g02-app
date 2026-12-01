import type { AgentHandler } from "@/lib/adapters/agent/types";
import type { NormalisedSpecCard } from "./spec-card";

export interface MatchCandidate {
  supplierId: string;
  businessName: string;
  city: string;
  productTypes: string[];
  minOrderQty: number;
  /**
   * This candidate's most recent TrackRecord, if one has ever been computed
   * for them (see RecordService) -- absent for a supplier with no order
   * history yet, which is a neutral fact, not a mark against them. Never a
   * review, a star rating, or anything a human typed in.
   *
   * Deliberately only the two fields that are real today: onTimeRate and
   * specMatchRate are a known schema gap (prisma-record-repo.ts) -- every
   * party's onTime/specMatched inputs are always null, so RecordService
   * computes both of those as a flat 0 for everyone, not "no data". Passing
   * that 0 to this agent as if it meant "a record of late/wrong-spec
   * deliveries" would be worse than passing nothing -- it would read as a
   * uniform, false, negative signal. disputeRate and medianResponseHours
   * have no such gap: both are derived from fields the schema actually has.
   */
  trackRecord?: {
    disputeRate: number;
    medianResponseHours: number;
    orderCount: number;
  };
}

export interface MatchAgentInput {
  specCard: NormalisedSpecCard;
  candidates: MatchCandidate[];
}

export interface MatchAgentOutput {
  shortlist: { supplierId: string; rankReason: string }[];
}

const SCHEMA = {
  type: "object",
  properties: {
    shortlist: {
      type: "array",
      items: {
        type: "object",
        properties: {
          supplierId: { type: "string" },
          rankReason: { type: "string" },
        },
        required: ["supplierId", "rankReason"],
        additionalProperties: false,
      },
    },
  },
  required: ["shortlist"],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT = `You rank suppliers from a fixed candidate list against a buyer's spec card.

You are given the spec card and the full list of candidate suppliers (from the seeded catalogue -- this is the only list you may choose from). Return a shortlist, ordered best-first, of the candidates that genuinely fit (matching product type, able to meet the minimum order quantity, reasonable city proximity if the spec card names one). For each, give a short, specific rankReason a buyer would find useful (e.g. "handles WOVEN_HDPE_BAG, MOQ well under the buyer's volume, same state as the delivery city").

Some candidates carry a trackRecord object -- disputeRate, medianResponseHours and orderCount, computed from that supplier's own real order history. Use it only as a tie-breaker among candidates who already fit on product, MOQ and city: prefer a lower disputeRate and a faster medianResponseHours when two candidates are otherwise close, and you may name it in the rankReason (e.g. "no disputes across 6 closed orders, replies in under a day"). A missing trackRecord, or one with orderCount 0, means this supplier has no history yet -- that is neutral, never a reason to rank them lower, since a new supplier with a good product fit is still a good fit.

You are ranking, not deciding: the buyer still chooses which of your shortlist to actually invite. Do not shortlist a supplier who is not in the candidate list, and do not shortlist every candidate just to seem thorough -- leave out anyone who is a poor fit and say nothing about them.`;

/**
 * MatchAgent -- per the BRD's second invariant ("no agent ever selects a
 * supplier on the buyer's behalf"), this agent's output is a ranked
 * SUGGESTION, not an invite: AgentRun.gateRequired is always true for this
 * agent, and nothing in this codebase is allowed to call
 * OrchestratorService.openRfq directly from this output without a human
 * approving the shortlist first.
 *
 * The handler also enforces the invariant itself, not just by convention:
 * any supplierId the model returns that wasn't in the candidate list it was
 * given is dropped rather than trusted, since accepting an invented ID
 * would be the agent effectively inventing a supplier to approach.
 */
export function createMatchAgentHandler(): AgentHandler<MatchAgentInput, MatchAgentOutput> {
  return async (input, ctx) => {
    const result = await ctx.llm.complete<MatchAgentOutput>({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify(input) },
      ],
      responseSchema: SCHEMA,
      schemaName: "MatchAgentOutput",
    });

    const validIds = new Set(input.candidates.map((c) => c.supplierId));
    const shortlist = result.parsed.shortlist.filter((entry) => validIds.has(entry.supplierId));

    return {
      output: { shortlist },
      model: result.model,
      gateRequired: true, // the buyer must approve this shortlist before any invite is sent
    };
  };
}

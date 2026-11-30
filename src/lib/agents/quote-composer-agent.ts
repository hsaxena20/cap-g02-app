import type { AgentHandler } from "@/lib/adapters/agent/types";

export interface QuoteComposerAgentInput {
  /** Every number here comes from the SUPPLIER's own input (a form, not a prompt) -- this agent never generates a number itself. */
  ratePaise: number;
  rateUom: string;
  freightAmountPaise: number;
  freightBasis: string;
  paymentTermsDays: number;
  gstBasisPoints: number;
  notes?: string;
}

export interface QuoteComposerAgentOutput {
  draftMessage: string;
}

const SCHEMA = {
  type: "object",
  properties: {
    draftMessage: { type: "string" },
    // The model must echo the numbers back verbatim. This is not data we
    // need -- it's a check: see the handler below.
    echoedRatePaise: { type: "number" },
    echoedFreightAmountPaise: { type: "number" },
  },
  required: ["draftMessage", "echoedRatePaise", "echoedFreightAmountPaise"],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT = `You write a clear, professional quote message for a supplier to review and send to a buyer.

You are given the exact numbers the supplier already entered themselves: rate, unit, freight, freight basis, payment terms, GST, and any notes. Write draftMessage using ONLY these numbers, formatted clearly (e.g. "₹105/kg, freight ₹2,500 extra (FOR destination), 18% GST, 30 days credit"). You must also echo ratePaise back as echoedRatePaise and freightAmountPaise back as echoedFreightAmountPaise, unchanged, in paise, as a check that you have not altered them.

Never change, round, discount, or recalculate any number. Never add a number that wasn't given to you. Your only job is wording, not pricing.`;

/**
 * QuoteComposerAgent -- the agent where the BRD's first invariant ("no
 * agent ever sets/sends a price on a supplier's behalf") has to be more
 * than a prompt instruction, because this is the one place in the system
 * where a model is anywhere near a quote's numbers. Every price figure in
 * QuoteComposerAgentInput comes from the supplier's own form input before
 * this handler is ever called -- never from the model.
 *
 * As a second line of defence, the model is required to echo the rate and
 * freight amounts back in its structured output, and the handler verifies
 * the echo matches the input exactly before accepting the draft. If a
 * provider-side quirk (retried call, truncated JSON, a model that "helpfully"
 * rounds) ever changes a number in transit, this throws instead of silently
 * using a quote with a different price than the supplier entered. This is
 * belt-and-braces alongside AgentRun.gateRequired being always true: a human
 * must still approve and send the quote regardless.
 */
export function createQuoteComposerAgentHandler(): AgentHandler<
  QuoteComposerAgentInput,
  QuoteComposerAgentOutput
> {
  return async (input, ctx) => {
    const result = await ctx.llm.complete<{
      draftMessage: string;
      echoedRatePaise: number;
      echoedFreightAmountPaise: number;
    }>({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify(input) },
      ],
      responseSchema: SCHEMA,
      schemaName: "QuoteComposerAgentOutput",
    });

    if (
      result.parsed.echoedRatePaise !== input.ratePaise ||
      result.parsed.echoedFreightAmountPaise !== input.freightAmountPaise
    ) {
      throw new Error(
        "QuoteComposerAgent: the model's echoed price figures did not match the supplier's own input " +
          `(rate ${result.parsed.echoedRatePaise} vs ${input.ratePaise}, ` +
          `freight ${result.parsed.echoedFreightAmountPaise} vs ${input.freightAmountPaise}). ` +
          "Refusing to use this draft -- no agent may alter a supplier's price."
      );
    }

    return {
      output: { draftMessage: result.parsed.draftMessage },
      model: result.model,
      gateRequired: true, // a quote can never be sent autonomously, full stop
    };
  };
}

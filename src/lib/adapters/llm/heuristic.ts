import type { LlmAdapter, LlmCompletionInput, LlmCompletionResult } from "./types";

/**
 * LlmAdapter: a deterministic, rule-based stand-in for a real LLM, used
 * automatically whenever OPENAI_API_KEY is not set (see
 * src/lib/adapters/agent/index.ts). It is not a test double like ./fake.ts
 * (which is scripted per-assertion in unit tests) -- this one genuinely
 * reads the agent's own prompt input and produces a schema-valid,
 * reasonably sensible answer with plain string/regex rules, no network
 * call and no API key required.
 *
 * Why this exists: the capstone needs to actually run end-to-end --
 * including the Playwright demo script -- in an environment with no
 * OpenAI credentials and no network access to api.openai.com. Every agent
 * still goes through AgentAdapter, still writes a real AgentRun row, and
 * still respects every BRD invariant (QuoteComposerAgent's price-echo
 * check runs against this adapter's output exactly as it would against a
 * real model's). What's different is only the quality of the reasoning: a
 * real OpenAiLlmAdapter call (set OPENAI_API_KEY) will read Hinglish,
 * ambiguous phrasing, and nuance this adapter's regexes cannot. This
 * adapter's honesty here is the same honesty as otp-store.ts's in-memory
 * store: a real deployment should set OPENAI_API_KEY; this is what the
 * system falls back to, visibly, rather than silently, when it isn't set.
 */
export function createHeuristicLlmAdapter(): LlmAdapter {
  return {
    async complete<T>(input: LlmCompletionInput): Promise<LlmCompletionResult<T>> {
      const parsed = dispatch(input) as T;
      return {
        parsed,
        raw: JSON.stringify(parsed),
        model: "heuristic-v1",
        usage: { promptTokens: 0, completionTokens: 0 },
      };
    },
  };
}

function userContent(input: LlmCompletionInput): string {
  return input.messages.find((m) => m.role === "user")?.content ?? "";
}

function dispatch(input: LlmCompletionInput): unknown {
  switch (input.schemaName) {
    case "NormalisedSpecCard":
      return normaliseSpecCard(userContent(input));
    case "RequirementAgentOutput":
      return requirementOutput(userContent(input));
    case "MatchAgentOutput":
      return matchOutput(userContent(input));
    case "QuoteComposerAgentOutput":
      return quoteComposerOutput(userContent(input));
    case "NegotiationAgentOutput":
      return negotiationOutput(userContent(input));
    default:
      throw new Error(`HeuristicLlmAdapter: no rule set for schema "${input.schemaName}"`);
  }
}

// --- NormaliseAgent ---------------------------------------------------------

const PRODUCT_KEYWORDS: { pattern: RegExp; productType: string }[] = [
  { pattern: /\bhdpe\b/i, productType: "WOVEN_HDPE_BAG" },
  { pattern: /\b(pp|polypropylene)\s*bag/i, productType: "WOVEN_PP_BAG" },
  { pattern: /\bwoven\s*pp\b/i, productType: "WOVEN_PP_BAG" },
  { pattern: /\b(ldpe|liner)\b/i, productType: "LDPE_LINER" },
  { pattern: /\bbopp\b/i, productType: "BOPP_BAG" },
];

const KNOWN_CITIES = [
  "Indore", "Bhopal", "Ahmedabad", "Rajkot", "Ludhiana",
  "Coimbatore", "Kanpur", "Surat", "Nagpur", "Hyderabad",
];

function normaliseSpecCard(rawText: string) {
  const productType =
    PRODUCT_KEYWORDS.find((k) => k.pattern.test(rawText))?.productType ?? "WOVEN_HDPE_BAG";

  const qtyMatch = rawText.match(/(\d[\d,]*(?:\.\d+)?)\s*(kg|kilograms?|kgs|pieces?|pcs|bags?)/i);
  let quantityValue: number | null = null;
  let quantityUom = "KG";
  let quantityAssumed = true;
  if (qtyMatch) {
    quantityValue = Number(qtyMatch[1].replace(/,/g, ""));
    const unit = qtyMatch[2].toLowerCase();
    quantityUom = unit.startsWith("piece") || unit.startsWith("pcs") ? "PIECES" : unit.startsWith("bag") ? "BAG" : "KG";
    quantityAssumed = false;
  }

  const gsmMatch = rawText.match(/(\d+(?:\.\d+)?)\s*gsm/i);
  const gsmValue = gsmMatch ? Number(gsmMatch[1]) : null;

  const city = KNOWN_CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(rawText)) ?? null;

  return {
    productType,
    quantity: { value: quantityValue, uom: quantityUom, assumed: quantityAssumed },
    gsm: { value: gsmValue, assumed: gsmValue === null },
    city: { value: city, assumed: city === null },
  };
}

// --- RequirementAgent --------------------------------------------------------

function requirementOutput(userMessage: string) {
  let parsed: { rawText?: string; specCard?: ReturnType<typeof normaliseSpecCard> } = {};
  try {
    parsed = JSON.parse(userMessage);
  } catch {
    // fall through with an empty spec card -- the caller passed something
    // unparseable, which should never happen from this codebase's own
    // callers, but this adapter fails soft rather than throwing on bad JSON.
  }
  const specCard = parsed.specCard;
  const clarifyingQuestions: string[] = [];
  const parts: string[] = [];

  if (specCard?.productType) {
    parts.push(specCard.productType.replaceAll("_", " ").toLowerCase());
  }
  if (specCard?.quantity && !specCard.quantity.assumed && specCard.quantity.value) {
    parts.push(`${specCard.quantity.value} ${specCard.quantity.uom.toLowerCase()}`);
  } else {
    clarifyingQuestions.push("What quantity do you need, and in what unit (kg, pieces, or bags)?");
  }
  if (specCard?.gsm && !specCard.gsm.assumed && specCard.gsm.value) {
    parts.push(`${specCard.gsm.value} gsm`);
  } else {
    clarifyingQuestions.push("What GSM (fabric weight) are you looking for?");
  }
  if (specCard?.city && !specCard.city.assumed && specCard.city.value) {
    parts.push(`delivered to ${specCard.city.value}`);
  } else {
    clarifyingQuestions.push("Which city should this be delivered to?");
  }

  const summary = parts.length > 0 ? `Looking for ${parts.join(", ")}.` : "Could not confidently summarise this requirement yet.";

  return { summary, clarifyingQuestions };
}

// --- MatchAgent ---------------------------------------------------------------

interface Candidate {
  supplierId: string;
  businessName: string;
  city: string;
  productTypes: string[];
  minOrderQty: number;
  // Only the fields that are real today -- see MatchCandidate's own
  // comment on why onTimeRate/specMatchRate are never read here.
  trackRecord?: { disputeRate: number; medianResponseHours: number; orderCount: number };
}

function matchOutput(userMessage: string) {
  let parsed: { specCard?: ReturnType<typeof normaliseSpecCard>; candidates?: Candidate[] } = {};
  try {
    parsed = JSON.parse(userMessage);
  } catch {
    return { shortlist: [] };
  }
  const candidates = parsed.candidates ?? [];
  const quantity = parsed.specCard?.quantity?.value ?? null;
  const city = parsed.specCard?.city?.value ?? null;

  const ranked = candidates
    .filter((c) => quantity === null || c.minOrderQty <= quantity)
    .map((c) => {
      const sameCity = city !== null && c.city.toLowerCase() === city.toLowerCase();
      const hasHistory = (c.trackRecord?.orderCount ?? 0) > 0;
      // Lower MOQ relative to the requested quantity is the primary fit
      // signal, same city a meaningful boost. Track record only breaks
      // ties among candidates already close on fit -- a tiny nudge, never
      // enough to outrank a clearly better product/MOQ/city match -- and a
      // supplier with no history yet (hasHistory false) gets no nudge
      // either way, not a penalty.
      const trackRecordNudge = hasHistory
        ? c.trackRecord!.disputeRate * 1000 + c.trackRecord!.medianResponseHours
        : 0;
      const score = (sameCity ? -1_000_000 : 0) + c.minOrderQty + trackRecordNudge;
      const reasonParts = [`handles ${c.productTypes.join("/")}`, `MOQ ${c.minOrderQty}`];
      if (quantity !== null) reasonParts.push(c.minOrderQty <= quantity ? "within the requested volume" : "above the requested volume");
      if (sameCity) reasonParts.push(`same city as the buyer (${c.city})`);
      if (hasHistory) {
        const disputePct = Math.round(c.trackRecord!.disputeRate * 100);
        reasonParts.push(`${disputePct}% dispute rate across ${c.trackRecord!.orderCount} orders`);
      }
      return { supplierId: c.supplierId, rankReason: reasonParts.join(", "), score };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map(({ supplierId, rankReason }) => ({ supplierId, rankReason }));

  return { shortlist: ranked };
}

// --- QuoteComposerAgent --------------------------------------------------------

interface QuoteInput {
  ratePaise: number;
  rateUom: string;
  freightAmountPaise: number;
  freightBasis: string;
  paymentTermsDays: number;
  gstBasisPoints: number;
  notes?: string;
}

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function quoteComposerOutput(userMessage: string) {
  const input = JSON.parse(userMessage) as QuoteInput;
  const freightLabel = input.freightBasis.replaceAll("_", " ").toLowerCase();
  const gstPercent = (input.gstBasisPoints / 100).toFixed(2);
  let draftMessage =
    `₹${rupees(input.ratePaise)}/${input.rateUom.toLowerCase()}, ` +
    `freight ₹${rupees(input.freightAmountPaise)} extra (${freightLabel}), ` +
    `${gstPercent}% GST, ${input.paymentTermsDays} days credit.`;
  if (input.notes) draftMessage += ` ${input.notes}`;

  return {
    draftMessage,
    echoedRatePaise: input.ratePaise,
    echoedFreightAmountPaise: input.freightAmountPaise,
  };
}

// --- NegotiationAgent -----------------------------------------------------------

function negotiationOutput(userMessage: string) {
  let parsed: { latestQuoteSummary?: string; buyerGoal?: string } = {};
  try {
    parsed = JSON.parse(userMessage);
  } catch {
    // fall through to generic wording below
  }
  const draftMessage = parsed.buyerGoal
    ? `Thanks for the quote (${parsed.latestQuoteSummary ?? "as sent"}). Would you be able to revisit it -- specifically, ${parsed.buyerGoal}? Open to discussing further.`
    : `Thanks for the quote (${parsed.latestQuoteSummary ?? "as sent"}). Could we discuss the terms a little further?`;

  return { draftMessage, suggestedCounterRatePaise: null };
}

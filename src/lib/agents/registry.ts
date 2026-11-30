import type { AgentHandler, AgentRegistry } from "@/lib/adapters/agent/types";
import { createMatchAgentHandler } from "./match-agent";
import { createNegotiationAgentHandler } from "./negotiation-agent";
import { createNormaliseAgentHandler } from "./normalise-agent";
import { createQuoteComposerAgentHandler } from "./quote-composer-agent";
import { createRequirementAgentHandler } from "./requirement-agent";

/**
 * The live AgentRegistry for this app: every LLM-backed BRD agent,
 * registered under its BRD name, ready to hand to
 * createInProcessAgentAdapter / createAgentAdapter. Each handler is typed
 * precisely in its own module; the cast to AgentHandler (unknown input/
 * output) here is just AgentRegistry's own erasure (see
 * src/lib/adapters/agent/types.ts) -- callers still get the real types back
 * because AgentAdapter.run is itself generic over TInput/TOutput.
 */
export function createLiveAgentRegistry(): AgentRegistry {
  return {
    NormaliseAgent: createNormaliseAgentHandler() as AgentHandler,
    RequirementAgent: createRequirementAgentHandler() as AgentHandler,
    MatchAgent: createMatchAgentHandler() as AgentHandler,
    NegotiationAgent: createNegotiationAgentHandler() as AgentHandler,
    QuoteComposerAgent: createQuoteComposerAgentHandler() as AgentHandler,
  };
}

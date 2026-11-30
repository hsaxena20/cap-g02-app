import { createOpenAiLlmAdapter } from "../llm/openai";
import { createHeuristicLlmAdapter } from "../llm/heuristic";
import type { LlmAdapter } from "../llm/types";
import { createInProcessAgentAdapter } from "./in-process";
import { createN8nAgentAdapter } from "./n8n";
import type { AgentAdapter, AgentRegistry, AgentRunRepo } from "./types";

export type { AgentAdapter, AgentHandler, AgentName, AgentRegistry, AgentRunRepo, AgentRunRequest, AgentRunResult, Role } from "./types";
export { createInProcessAgentAdapter } from "./in-process";
export { createN8nAgentAdapter } from "./n8n";

/**
 * Picks the LlmAdapter the in-process runtime calls. LLM_PROVIDER=openai
 * forces the real OpenAI adapter (and lets a missing key fail loudly, as
 * openai.ts already does); LLM_PROVIDER=heuristic forces the deterministic
 * one. Left unset, this defaults to whichever one can actually run: OpenAI
 * when OPENAI_API_KEY is present, the heuristic adapter when it isn't --
 * so a from-scratch checkout with no credentials configured still runs the
 * whole app (including the Playwright demo script) instead of every
 * LLM-backed route failing with "OPENAI_API_KEY is not set."
 */
function selectLlmAdapter(): LlmAdapter {
  const provider = process.env.LLM_PROVIDER;
  if (provider === "openai") return createOpenAiLlmAdapter();
  if (provider === "heuristic") return createHeuristicLlmAdapter();
  return process.env.OPENAI_API_KEY ? createOpenAiLlmAdapter() : createHeuristicLlmAdapter();
}

/**
 * Selects the AgentAdapter runtime from AGENT_RUNTIME ("n8n" | "inprocess"),
 * defaulting to "inprocess" per the decision recorded in the BRD and
 * docs/n8n-contract.md. `registry` is only used by the inprocess runtime
 * (the n8n runtime has no handlers to look up); callers building the
 * in-process agents pass their handlers here as each one is built.
 */
export function createAgentAdapter(options: {
  repo: AgentRunRepo;
  registry: AgentRegistry;
}): AgentAdapter {
  const runtime = process.env.AGENT_RUNTIME || "inprocess";

  switch (runtime) {
    case "n8n":
      return createN8nAgentAdapter();
    case "inprocess":
      return createInProcessAgentAdapter({
        llm: selectLlmAdapter(),
        repo: options.repo,
        registry: options.registry,
      });
    default:
      throw new Error(
        `createAgentAdapter: unknown AGENT_RUNTIME "${runtime}" -- expected "n8n" or "inprocess"`
      );
  }
}

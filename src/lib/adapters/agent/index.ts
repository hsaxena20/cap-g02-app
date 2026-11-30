import { createOpenAiLlmAdapter } from "../llm/openai";
import { createInProcessAgentAdapter } from "./in-process";
import { createN8nAgentAdapter } from "./n8n";
import type { AgentAdapter, AgentRegistry, AgentRunRepo } from "./types";

export type { AgentAdapter, AgentHandler, AgentName, AgentRegistry, AgentRunRepo, AgentRunRequest, AgentRunResult, Role } from "./types";
export { createInProcessAgentAdapter } from "./in-process";
export { createN8nAgentAdapter } from "./n8n";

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
        llm: createOpenAiLlmAdapter(),
        repo: options.repo,
        registry: options.registry,
      });
    default:
      throw new Error(
        `createAgentAdapter: unknown AGENT_RUNTIME "${runtime}" -- expected "n8n" or "inprocess"`
      );
  }
}

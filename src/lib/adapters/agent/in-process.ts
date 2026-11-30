import type { LlmAdapter } from "../llm/types";
import type {
  AgentAdapter,
  AgentRegistry,
  AgentRunRepo,
  AgentRunRequest,
  AgentRunResult,
} from "./types";

/**
 * AgentAdapter: in-process runtime, and this build's default
 * (AGENT_RUNTIME=inprocess) -- see docs/n8n-contract.md for why.
 *
 * "Calls LlmAdapter directly" per the BRD: this class holds no reasoning of
 * its own. It looks up the handler registered for the requested agentName,
 * runs it with the shared LlmAdapter, and persists exactly one AgentRun row
 * per call -- the same row shape N8nAgentAdapter writes, so a caller can't
 * tell which runtime produced a given row just by reading the table.
 *
 * `registry` starts empty until each LLM-backed BRD agent (RequirementAgent,
 * MatchAgent, NormaliseAgent, NegotiationAgent, QuoteComposerAgent) is built
 * and registers its handler. (AutonomyAgent is also named "Agent" by the BRD
 * but is a pure dial lookup with no model call -- see
 * src/lib/services/autonomy/ -- so it is never registered here.) Requesting
 * an agentName with no
 * registered handler fails loudly rather than silently returning nothing,
 * so a caller never mistakes "not built yet" for "ran and produced no
 * output."
 */
export function createInProcessAgentAdapter(options: {
  llm: LlmAdapter;
  repo: AgentRunRepo;
  registry: AgentRegistry;
}): AgentAdapter {
  const { llm, repo, registry } = options;

  return {
    async run<TInput, TOutput>(
      request: AgentRunRequest<TInput>
    ): Promise<AgentRunResult<TOutput>> {
      const handler = registry[request.agentName];
      if (!handler) {
        throw new Error(
          `InProcessAgentAdapter: no handler registered for "${request.agentName}" yet. ` +
            `Register one in the agent registry before calling it.`
        );
      }

      const { output, model, gateRequired } = await handler(request.input, {
        llm,
        rfqId: request.rfqId,
        actorUserId: request.actorUserId,
        actorRole: request.actorRole,
      });

      const row = await repo.createAgentRun({
        agentName: request.agentName,
        rfqId: request.rfqId,
        actorUserId: request.actorUserId,
        input: request.input,
        output,
        model,
        gateRequired,
      });

      return {
        agentRunId: row.id,
        output: output as TOutput,
        gateRequired,
      };
    },
  };
}

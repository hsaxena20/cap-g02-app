import type { AgentAdapter, AgentRunRequest, AgentRunResult } from "./types";

/**
 * AgentAdapter: n8n runtime (AGENT_RUNTIME=n8n). Opt-in, demo-only, and NOT
 * the default -- see docs/n8n-contract.md for the full finding this is
 * built from. Summary of why every call below fails on purpose rather than
 * faking success:
 *
 * The BRD's own integration section assumed each of the six agent names
 * (RequirementAgent, MatchAgent, ...) could be posted to as its own
 * webhook, with a synchronous JSON response validated against that agent's
 * schema. Reading both existing workflows (the BRD's own mandated "first
 * task") found the opposite on every count:
 *   1. Both workflows are triggered by n8n-nodes-base.telegramTrigger --
 *      which fires ONLY on a real inbound message from a user's own
 *      Telegram client to the bot. There is no webhook this app can POST
 *      an agent request to and have it run; a bot's own sendMessage API
 *      call sends a message TO a chat, it cannot inject an inbound
 *      "message from the user" that would trigger this node.
 *   2. Even a real Telegram message produces no synchronous HTTP response
 *      -- the reply is a separate outbound "Send To Telegram" call. There
 *      is nothing for this adapter to read back.
 *   3. Each workflow has exactly one top-level agent (Sourcing Copilot /
 *      Quote Response Copilot) that calls named sub-agent tools
 *      conversationally. There is no way to invoke "just the
 *      ranking_agent tool" from outside and get only its output.
 *   4. Neither workflow validates its output against a JSON schema; both
 *      produce free-text chat.
 *
 * So this adapter cannot fulfil the AgentAdapter contract for any
 * AgentName today, and says so clearly rather than returning a fabricated
 * or partial result a caller might mistake for a real one. It exists so
 * `AGENT_RUNTIME=n8n` is a selectable, non-crashing configuration for
 * demoing the existing bots side-by-side with the app, not so the app can
 * depend on it for real agent calls -- that's what AGENT_RUNTIME=inprocess
 * (the default) is for.
 *
 * What WOULD make this adapter real: the six small Webhook-triggered
 * sub-workflows sketched at the end of docs/n8n-contract.md, each taking a
 * structured request and returning a structured response via "Respond to
 * Webhook." Until those exist, every call here is a documented gap, not a
 * silent one.
 */
export function createN8nAgentAdapter(): AgentAdapter {
  return {
    async run<TInput, TOutput>(
      request: AgentRunRequest<TInput>
    ): Promise<AgentRunResult<TOutput>> {
      throw new Error(
        `N8nAgentAdapter: "${request.agentName}" cannot be run through the n8n runtime. ` +
          `The existing Buyer Bot / Supplier Bot workflows have no webhook-triggered, ` +
          `schema-validated endpoint for any of the six agents -- they are Telegram-triggered, ` +
          `free-text conversational agents with no synchronous response. ` +
          `See docs/n8n-contract.md for the full finding and what would need to change. ` +
          `Set AGENT_RUNTIME=inprocess (this build's default) to run agents for real.`
      );
    },
  };
}

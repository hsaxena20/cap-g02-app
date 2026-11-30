import type { LlmAdapter } from "../llm/types";

// AgentAdapter -- the BRD's own "n8n integration" section, in full:
// "Interface selected by AGENT_RUNTIME=n8n|inprocess. N8nAgentAdapter posts
// to the real Buyer/Supplier bot webhooks ... and validates against each
// agent's JSON schema. InProcessAgentAdapter calls LlmAdapter directly.
// Both write the same AgentRun row."
//
// docs/n8n-contract.md (written as the BRD's own mandated first task,
// before any of this file existed) found that the real n8n workflows do
// NOT expose the shape that paragraph assumes: no synchronous response, one
// monolithic conversational agent per workflow rather than six separately
// invocable branches, and no JSON-schema-validated output. See that file
// for the full finding and for exactly what N8nAgentAdapter can and cannot
// honestly do as a result -- summarised in n8n.ts's own file comment.

export type Role = "BUYER" | "SUPPLIER";

// The five BRD agent names that are actually LLM-involving, and so go
// through this adapter. AutonomyAgent is also named "Agent" by the BRD but
// is a pure dial lookup with no model call (see
// src/lib/services/autonomy/) -- it lives beside ChaseAgent,
// OrchestratorService, SettlementService and RecordService as a plain
// deterministic service, not routed through AgentAdapter.
export type AgentName =
  | "RequirementAgent"
  | "MatchAgent"
  | "NormaliseAgent"
  | "NegotiationAgent"
  | "QuoteComposerAgent";

export interface AgentRunRequest<TInput = unknown> {
  agentName: AgentName;
  rfqId: string;
  actorUserId: string;
  actorRole: Role;
  input: TInput;
}

export interface AgentRunResult<TOutput = unknown> {
  agentRunId: string;
  output: TOutput;
  gateRequired: boolean;
}

export interface AgentAdapter {
  run<TInput = unknown, TOutput = unknown>(
    request: AgentRunRequest<TInput>
  ): Promise<AgentRunResult<TOutput>>;
}

/**
 * The persistence seam for AgentRun rows, kept narrow and Prisma-free for
 * the same reason as auth/types.ts's AccessRepo: both AgentAdapter
 * implementations are unit-testable against an in-memory fake, and Prisma
 * stays an adapter detail (src/lib/db/prisma-agent-run-repo.ts).
 */
export interface AgentRunRepo {
  createAgentRun(input: {
    agentName: string;
    rfqId: string | null;
    actorUserId: string;
    input: unknown;
    output: unknown;
    model: string;
    gateRequired: boolean;
  }): Promise<{ id: string }>;
}

/**
 * One BRD agent's actual reasoning, supplied by that agent's own module
 * once it's built (task: "the six LLM-backed BRD agents", not yet started).
 * InProcessAgentAdapter is deliberately built against this registry shape
 * now, before any handler exists, so adding RequirementAgent et al. later
 * means registering a handler here -- not touching the adapter.
 */
export type AgentHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
  ctx: { llm: LlmAdapter; rfqId: string; actorUserId: string; actorRole: Role }
) => Promise<{ output: TOutput; model: string; gateRequired: boolean }>;

export type AgentRegistry = Partial<Record<AgentName, AgentHandler>>;

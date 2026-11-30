import { describe, expect, it } from "vitest";
import { createN8nAgentAdapter } from "./n8n";
import type { AgentName } from "./types";

describe("createN8nAgentAdapter", () => {
  const adapter = createN8nAgentAdapter();

  const agentNames: AgentName[] = [
    "RequirementAgent",
    "MatchAgent",
    "NormaliseAgent",
    "NegotiationAgent",
    "QuoteComposerAgent",
    "AutonomyAgent",
  ];

  it.each(agentNames)(
    "throws a clear, documented error for %s rather than faking a result",
    async (agentName) => {
      await expect(
        adapter.run({
          agentName,
          rfqId: "rfq-1",
          actorUserId: "buyer-1",
          actorRole: "BUYER",
          input: {},
        })
      ).rejects.toThrow(/n8n-contract\.md/);
    }
  );
});

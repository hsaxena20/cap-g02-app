import { describe, expect, it, vi } from "vitest";
import { fakeLlmAdapter } from "../llm/fake";
import { createInProcessAgentAdapter } from "./in-process";
import type { AgentRegistry, AgentRunRepo } from "./types";

function fakeRepo(): AgentRunRepo & { rows: unknown[] } {
  const rows: unknown[] = [];
  return {
    rows,
    async createAgentRun(input) {
      rows.push(input);
      return { id: `run-${rows.length}` };
    },
  };
}

describe("createInProcessAgentAdapter", () => {
  it("runs the registered handler and persists one AgentRun row", async () => {
    const llm = fakeLlmAdapter(() => ({ normalised: true }));
    const repo = fakeRepo();
    const handler = vi.fn(async (input: unknown, ctx) => {
      const { raw } = input as { raw: string };
      const result = await ctx.llm.complete({
        messages: [{ role: "user", content: raw }],
        responseSchema: { type: "object" },
        schemaName: "NormaliseAgentOutput",
      });
      return { output: result.parsed, model: result.model, gateRequired: false };
    });
    const registry: AgentRegistry = { NormaliseAgent: handler };

    const adapter = createInProcessAgentAdapter({ llm, repo, registry });
    const result = await adapter.run({
      agentName: "NormaliseAgent",
      rfqId: "rfq-1",
      actorUserId: "buyer-1",
      actorRole: "BUYER",
      input: { raw: "500 kg HDPE bags" },
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(result.output).toEqual({ normalised: true });
    expect(result.gateRequired).toBe(false);
    expect(result.agentRunId).toBe("run-1");
    expect(repo.rows).toEqual([
      {
        agentName: "NormaliseAgent",
        rfqId: "rfq-1",
        actorUserId: "buyer-1",
        input: { raw: "500 kg HDPE bags" },
        output: { normalised: true },
        model: "fake",
        gateRequired: false,
      },
    ]);
  });

  it("throws clearly for an agent with no registered handler, and writes no AgentRun row", async () => {
    const llm = fakeLlmAdapter(() => ({}));
    const repo = fakeRepo();
    const adapter = createInProcessAgentAdapter({ llm, repo, registry: {} });

    await expect(
      adapter.run({
        agentName: "MatchAgent",
        rfqId: "rfq-1",
        actorUserId: "buyer-1",
        actorRole: "BUYER",
        input: {},
      })
    ).rejects.toThrow(/no handler registered for "MatchAgent"/);

    expect(repo.rows).toHaveLength(0);
  });
});

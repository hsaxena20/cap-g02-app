import { describe, expect, it } from "vitest";
import { fakeLlmAdapter } from "@/lib/adapters/llm/fake";
import { createNormaliseAgentHandler } from "./normalise-agent";
import { evalQueries } from "@/fixtures/eval-queries";

describe("NormaliseAgent", () => {
  it("sends the schema and raw text through LlmAdapter and returns its parsed output unchanged", async () => {
    const canned = evalQueries[0].expected;
    const llm = fakeLlmAdapter((req) => {
      expect(req.schemaName).toBe("NormalisedSpecCard");
      expect(req.messages[1].content).toBe(evalQueries[0].rawText);
      return canned;
    });
    const handler = createNormaliseAgentHandler();

    const result = await handler(
      { rawText: evalQueries[0].rawText },
      { llm, rfqId: "rfq-1", actorUserId: "buyer-1", actorRole: "BUYER" }
    );

    expect(result.output).toEqual(canned);
    expect(result.gateRequired).toBe(false);
    expect(result.model).toBe("fake");
  });
});

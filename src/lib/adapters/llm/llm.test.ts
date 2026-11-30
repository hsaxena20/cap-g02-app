import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeLlmAdapter } from "./fake";
import { createOpenAiLlmAdapter } from "./openai";

describe("fakeLlmAdapter", () => {
  it("returns whatever the script produces, wrapped in the LlmCompletionResult shape", async () => {
    const adapter = fakeLlmAdapter((input) => ({
      echoedSchemaName: input.schemaName,
      messageCount: input.messages.length,
    }));

    const result = await adapter.complete({
      messages: [{ role: "user", content: "hello" }],
      responseSchema: { type: "object" },
      schemaName: "TestSchema",
    });

    expect(result.parsed).toEqual({
      echoedSchemaName: "TestSchema",
      messageCount: 1,
    });
    expect(result.model).toBe("fake");
    expect(result.raw).toBe(JSON.stringify(result.parsed));
  });
});

describe("createOpenAiLlmAdapter", () => {
  const originalKey = process.env.OPENAI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = originalKey;
    }
    vi.unstubAllGlobals();
  });

  it("throws a clear error when OPENAI_API_KEY is not set, without making a network call", async () => {
    delete process.env.OPENAI_API_KEY;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const adapter = createOpenAiLlmAdapter();
    await expect(
      adapter.complete({
        messages: [{ role: "user", content: "hello" }],
        responseSchema: { type: "object" },
        schemaName: "TestSchema",
      })
    ).rejects.toThrow(/OPENAI_API_KEY/);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

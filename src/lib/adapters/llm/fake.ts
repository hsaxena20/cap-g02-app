import type {
  LlmAdapter,
  LlmCompletionInput,
  LlmCompletionResult,
} from "./types";

/**
 * LlmAdapter: deterministic test double. Every LLM-backed agent's unit
 * tests use this instead of the real OpenAI adapter, so the suite runs
 * without a network call or an API key and is fully deterministic. `script`
 * is given the exact input the agent built (messages + schema) and returns
 * the value to hand back as `parsed` -- the test asserts on what the agent
 * did with that value, not on anything the model actually said.
 */
export function fakeLlmAdapter(
  script: (input: LlmCompletionInput) => unknown
): LlmAdapter {
  return {
    async complete<T>(
      input: LlmCompletionInput
    ): Promise<LlmCompletionResult<T>> {
      const parsed = script(input) as T;
      return {
        parsed,
        raw: JSON.stringify(parsed),
        model: "fake",
        usage: { promptTokens: 0, completionTokens: 0 },
      };
    },
  };
}

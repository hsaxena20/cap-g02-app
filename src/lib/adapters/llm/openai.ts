import type {
  LlmAdapter,
  LlmCompletionInput,
  LlmCompletionResult,
} from "./types";

/**
 * LlmAdapter: real implementation, OpenAI's Chat Completions API with
 * structured outputs (response_format: json_schema, strict mode) so every
 * agent's output is validated against its own schema by the provider
 * itself, not just hoped for from a prompt.
 *
 * Reads OPENAI_API_KEY and OPENAI_MODEL from the environment at call time
 * (not at import time), so a missing key fails the specific request that
 * needed it rather than crashing the whole process at startup. Defaults
 * OPENAI_MODEL to "gpt-4.1" to match the model the existing n8n workflows
 * already use (see docs/n8n-contract.md), so behaviour stays comparable
 * between the n8n runtime and this in-process one.
 *
 * This adapter makes a real network call and is not exercised by the unit
 * test suite (no API key is available in this build environment); it is
 * covered by the fake adapter (./fake.ts) for every agent unit test, and by
 * a manual smoke test once a real key is configured in deployment.
 */
export function createOpenAiLlmAdapter(): LlmAdapter {
  return {
    async complete<T>(
      input: LlmCompletionInput
    ): Promise<LlmCompletionResult<T>> {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "OpenAiLlmAdapter: OPENAI_API_KEY is not set. Set it in the environment before calling any LLM-backed agent."
        );
      }
      const model = process.env.OPENAI_MODEL || "gpt-4.1";

      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: input.messages,
            response_format: {
              type: "json_schema",
              json_schema: {
                name: input.schemaName,
                schema: input.responseSchema,
                strict: true,
              },
            },
          }),
        }
      );

      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          `OpenAiLlmAdapter: request failed (${response.status}): ${body}`
        );
      }

      const data = (await response.json()) as {
        model: string;
        choices: { message: { content: string } }[];
        usage?: { prompt_tokens: number; completion_tokens: number };
      };

      const raw = data.choices[0]?.message?.content;
      if (!raw) {
        throw new Error(
          "OpenAiLlmAdapter: response contained no message content"
        );
      }

      let parsed: T;
      try {
        parsed = JSON.parse(raw) as T;
      } catch {
        throw new Error(
          `OpenAiLlmAdapter: response content was not valid JSON for schema "${input.schemaName}": ${raw}`
        );
      }

      return {
        parsed,
        raw,
        model: data.model,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
        },
      };
    },
  };
}

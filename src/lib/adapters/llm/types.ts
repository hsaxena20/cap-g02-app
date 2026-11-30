// LlmAdapter -- per the BRD's adapter table: "LlmAdapter: one provider,
// server-side only." Every LLM-involving BRD agent (RequirementAgent,
// MatchAgent, NormaliseAgent, NegotiationAgent, QuoteComposerAgent,
// AutonomyAgent's drafting step) goes through this single interface, so the
// provider is swappable in one place and never imported directly by agent
// code. "Server-side only" means: no API key, request or response from this
// adapter is ever sent to the browser -- callers run in API routes / server
// actions, never in client components.

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionInput {
  messages: LlmMessage[];
  /** JSON Schema the structured response must validate against. */
  responseSchema: Record<string, unknown>;
  /** Name under which the schema is registered with the provider; also used in error messages. */
  schemaName: string;
}

export interface LlmCompletionResult<T = unknown> {
  parsed: T;
  raw: string;
  model: string;
  usage: { promptTokens: number; completionTokens: number };
}

export interface LlmAdapter {
  complete<T = unknown>(
    input: LlmCompletionInput
  ): Promise<LlmCompletionResult<T>>;
}

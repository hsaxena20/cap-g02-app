// Barrel for the four BRD-specified simulated adapters (Payment,
// Notification, Verification, LLM). The fifth adapter, AgentAdapter, lives
// in its own module (src/lib/adapters/agent/) because it is selected at
// runtime via AGENT_RUNTIME and composes the LlmAdapter exported here
// rather than sitting alongside it as a peer.

export type { PaymentAdapter, PaymentMovementResult } from "./payment/types";
export { simulatedPaymentAdapter } from "./payment/simulated";

export type { GstinCheckResult, VerificationAdapter } from "./verification/types";
export { formatOnlyVerificationAdapter } from "./verification/format-only";

export type {
  NotificationAdapter,
  NotificationChannel,
  NotificationDispatchInput,
  NotificationDispatchResult,
} from "./notification/types";
export { consoleInAppNotificationAdapter } from "./notification/console-in-app";

export type {
  LlmAdapter,
  LlmCompletionInput,
  LlmCompletionResult,
  LlmMessage,
} from "./llm/types";
export { createOpenAiLlmAdapter } from "./llm/openai";
export { fakeLlmAdapter } from "./llm/fake";

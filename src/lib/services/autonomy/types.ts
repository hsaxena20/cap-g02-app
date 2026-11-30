// AutonomyAgent -- named "Agent" by the BRD, but a pure dial lookup with no
// model call, so it is a plain deterministic service like ChaseAgent
// (see src/lib/adapters/agent/types.ts for why it is NOT routed through
// AgentAdapter). Per SupplierProfile.autonomy in schema.prisma: "Non-price
// autonomy dial only (FR-S5) ... QUOTE_SEND / ORDER_ACCEPT are never
// represented here." That sentence is enforced here at the type level, not
// just by convention: AutonomyAction is exactly the dial's five keys, so
// there is no value of this type that could ask "can a quote be sent
// autonomously" -- the question is simply not expressible.

export interface AutonomyDial {
  acknowledge: boolean;
  shareCatalogue: boolean;
  confirmStock: boolean;
  followUp: boolean;
  resendQuote: boolean;
}

export type AutonomyAction = keyof AutonomyDial;

export interface AutonomyService {
  /**
   * May a drafted message/action of this kind be sent without a human
   * approving it first? Missing or malformed dial data defaults to false
   * (require approval) rather than true -- a parse failure must never
   * fail open into autonomous sending.
   */
  canAutoSend(dial: Partial<AutonomyDial> | null | undefined, action: AutonomyAction): boolean;
}

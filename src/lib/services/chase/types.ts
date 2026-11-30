// ChaseAgent -- listed among the BRD's deterministic services (named
// "Agent" in the BRD despite having no LLM step, which is why it lives
// beside OrchestratorService/SettlementService/RecordService here rather
// than going through AgentAdapter). Its job, per the BRD's chase/widening
// behaviour: an RFQ invite that gets no response within a fixed window
// should be chased, and if it still gets no response, the buyer's
// discovery/shortlist should widen to bring in more suppliers rather than
// silently waiting forever on ones who may never answer.

export type ChaseAction =
  | { type: "CHASE"; rfqInviteId: string }
  | { type: "WIDEN"; rfqId: string; rfqInviteId: string };

export interface PendingInvite {
  rfqInviteId: string;
  rfqId: string;
  invitedAt: Date;
  /** Already-sent chase reminders for this invite, oldest first. */
  chasedAt: Date[];
}

export interface ChaseRepo {
  /** Every RfqInvite still awaiting a response (status INVITED or VIEWED, no respondedAt). */
  getPendingInvites(now: Date): Promise<PendingInvite[]>;
  recordChase(rfqInviteId: string, at: Date): Promise<void>;
  markNoResponse(rfqInviteId: string): Promise<void>;
  /**
   * rfq.chase -- BRD Notification outbox table, supplier-facing reminder
   * that an invite is still awaiting a response. The BRD names two stages
   * (chase_4h, chase_8h); this build chases once, at the single window
   * decide() above checks, so there is one templateKey, not two -- the
   * same already-documented departure as this agent's timing itself.
   */
  notifyChase(rfqInviteId: string): Promise<void>;
}

export interface ChaseAgent {
  /** Scans all pending invites and returns the actions taken (chase sent, or widened). */
  run(now?: Date): Promise<ChaseAction[]>;
}

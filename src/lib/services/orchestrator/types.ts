import type { NotificationChannel } from "@/lib/adapters/notification/types";

// OrchestratorService -- the BRD's own deterministic service for RFQ
// fan-out: turning a buyer's RFQ plus MatchAgent's ranked shortlist into
// RfqInvite rows, and notifying each invited supplier. Deterministic
// because "which suppliers get invited" was already decided by MatchAgent
// (an LLM call, routed through AgentAdapter) before this service runs --
// this service only persists that decision and fans out the notifications,
// per the BRD's second invariant: "no agent ever selects a supplier on the
// buyer's behalf" is about who makes the ranking call, not about this
// bookkeeping step.

export interface InviteCandidate {
  supplierId: string;
  rankReason: string;
}

export interface OrchestratorRepo {
  getRfq(rfqId: string): Promise<{ id: string; status: string } | null>;
  /** Creates invite rows for candidates not already invited on this RFQ (the unique [rfqId, supplierId] index is the guard); returns only the ones actually created. */
  createInvites(
    rfqId: string,
    candidates: InviteCandidate[]
  ): Promise<{ rfqInviteId: string; supplierId: string }[]>;
  setRfqStatus(rfqId: string, status: "OPEN"): Promise<void>;
  /** Writes a PENDING Notification row for a newly invited supplier and returns it ready to dispatch. */
  createInviteNotification(
    supplierId: string,
    rfqId: string,
    rfqInviteId: string
  ): Promise<{
    id: string;
    channel: NotificationChannel;
    recipientUserId: string;
    templateKey: string;
    payload: unknown;
    deepLink: string;
  }>;
  markNotificationState(notificationId: string, state: "SENT" | "FAILED"): Promise<void>;
}

export interface OrchestratorService {
  /** First fan-out for a freshly-ranked RFQ: DRAFT -> OPEN plus one invite per candidate. */
  openRfq(
    rfqId: string,
    candidates: InviteCandidate[]
  ): Promise<{ invitedSupplierIds: string[] }>;
  /** Later fan-out onto an already-OPEN RFQ, e.g. triggered by ChaseAgent's WIDEN action. Already-invited suppliers are skipped. */
  widen(
    rfqId: string,
    candidates: InviteCandidate[]
  ): Promise<{ invitedSupplierIds: string[] }>;
}

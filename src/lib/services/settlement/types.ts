// SettlementService -- the BRD's own keystone sentence for this service:
// "SettlementService owns every transition on Hold and nothing else writes
// to it: not a controller, not the UI, not an agent." And the fourth
// non-negotiable invariant: "held funds never release without buyer
// delivery confirmation or 72-hour clock expiry." This file is the only
// place either of those sentences gets implemented.

export type HoldState =
  | "INITIATED"
  | "FUNDED"
  | "DELIVERY_CONFIRMED"
  | "RELEASED"
  | "DISPUTED";

export interface HoldRecord {
  id: string;
  orderId: string;
  state: HoldState;
  amountPaise: number;
  fundedAt: Date | null;
  deliveryConfirmedAt: Date | null;
  autoReleaseAt: Date | null;
  releasedAt: Date | null;
}

export interface SettlementRepo {
  getHold(orderId: string): Promise<HoldRecord | null>;
  createHold(input: { orderId: string; amountPaise: number }): Promise<HoldRecord>;
  updateHold(
    orderId: string,
    patch: Partial<Omit<HoldRecord, "id" | "orderId">>
  ): Promise<HoldRecord>;
  /**
   * Writes a MessageKind.SYSTEM row to the order's own thread, per the BRD:
   * "every Hold state change is written as a system message." The repo
   * resolves orderId -> threadId itself (via Order -> Quote -> RfqInvite)
   * so this service never needs to know that chain.
   */
  appendSystemMessage(orderId: string, body: string): Promise<void>;
  /**
   * Writes a Notification outbox row for the order's buyer or supplier and
   * dispatches it, per the BRD's Notification outbox table (hold.funded,
   * hold.released, dispute.raised are all supplier-facing there). The repo
   * resolves orderId -> both party userIds itself, same pattern as
   * appendSystemMessage's threadId resolution.
   */
  notify(input: {
    orderId: string;
    to: "BUYER" | "SUPPLIER";
    templateKey: string;
    payload: unknown;
    deepLink: string;
  }): Promise<void>;
  /**
   * Resolves the order's two counterparties, so this service can recompute
   * both of their TrackRecords after a transition that changes one --
   * RecordService's own doc comment says it should be "called after each
   * order closes or dispute resolves"; this is how that actually happens.
   */
  getOrderParties(orderId: string): Promise<{ buyerId: string; supplierId: string }>;
}

export interface SettlementService {
  createHold(orderId: string, amountPaise: number): Promise<HoldRecord>;
  fund(orderId: string): Promise<HoldRecord>;
  confirmDelivery(orderId: string): Promise<HoldRecord>;
  /** Releases the hold if its auto-release clock has passed and it is still FUNDED; otherwise a no-op. */
  autoReleaseIfDue(orderId: string, now?: Date): Promise<HoldRecord>;
  dispute(orderId: string): Promise<HoldRecord>;
}

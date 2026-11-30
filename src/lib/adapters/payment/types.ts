// PaymentAdapter -- the simulated-hold adapter from the BRD's adapter table:
// "PaymentAdapter: simulated hold. 4 states + 72h auto-release persisted for
// real." The adapter itself only simulates the MOVEMENT of money (the
// external gateway side) -- it never writes a Hold row. Persisting the four
// Hold states (FUNDED / DELIVERY_CONFIRMED / RELEASED / DISPUTED) and the
// 72-hour auto-release clock is SettlementService's job, per the BRD: "owns
// every transition on Hold and nothing else writes to it." SettlementService
// calls this adapter to get a provider-shaped reference for its own Hold
// row, then persists the transition itself via Prisma.

export interface PaymentMovementResult {
  providerRef: string;
  amountPaise: number;
  occurredAt: Date;
}

export interface PaymentAdapter {
  /** Move the order amount into the hold. Called once, when the buyer funds an order. */
  fundHold(input: {
    orderId: string;
    amountPaise: number;
  }): Promise<PaymentMovementResult>;

  /**
   * Release the held amount to the supplier. Called once, either by the
   * 72-hour auto-release clock or by delivery confirmation -- whichever
   * SettlementService decides fires first.
   */
  releaseHold(input: {
    orderId: string;
    amountPaise: number;
  }): Promise<PaymentMovementResult>;
}

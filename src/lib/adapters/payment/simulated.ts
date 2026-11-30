import { randomUUID } from "node:crypto";
import type { PaymentAdapter, PaymentMovementResult } from "./types";

/**
 * PaymentAdapter: this build. No real money moves -- every call returns a
 * real provider-shaped reference and timestamp immediately, so
 * SettlementService always has something concrete to persist on the Hold
 * row. The simulation is in what happens to real money (nothing); the
 * shape of what's returned is what a real gateway adapter would also return,
 * so swapping this out later touches no caller.
 */
export const simulatedPaymentAdapter: PaymentAdapter = {
  async fundHold({ amountPaise }) {
    return simulate(amountPaise);
  },
  async releaseHold({ amountPaise }) {
    return simulate(amountPaise);
  },
};

function simulate(amountPaise: number): PaymentMovementResult {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error(
      `PaymentAdapter: amountPaise must be a positive integer (paise), got ${amountPaise}`
    );
  }
  return {
    providerRef: `SIM-${randomUUID()}`,
    amountPaise,
    occurredAt: new Date(),
  };
}

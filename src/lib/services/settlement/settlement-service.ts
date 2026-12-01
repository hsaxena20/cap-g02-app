import type { PaymentAdapter } from "@/lib/adapters/payment/types";
import type { HoldRecord, SettlementRepo, SettlementService } from "./types";
import type { RecordService } from "@/lib/services/record/types";

const DEFAULT_AUTO_RELEASE_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours, per the BRD

function rupees(paise: number): string {
  return (paise / 100).toFixed(2);
}

/**
 * The only implementation of SettlementService there should ever be. Every
 * method here either throws (the requested transition isn't legal from the
 * hold's current state) or performs exactly the one transition it's named
 * for -- no method silently chains into another unless the BRD itself says
 * the transition does ("confirm delivery" immediately releases, because the
 * BRD names delivery confirmation as one of the two release triggers, not
 * as a step before a separate release call).
 */
export function createSettlementService(options: {
  repo: SettlementRepo;
  payment: PaymentAdapter;
  recordService: Pick<RecordService, "recompute">;
  autoReleaseWindowMs?: number;
}): SettlementService {
  const { repo, payment, recordService } = options;
  const windowMs = options.autoReleaseWindowMs ?? DEFAULT_AUTO_RELEASE_WINDOW_MS;

  async function requireHold(orderId: string): Promise<HoldRecord> {
    const hold = await repo.getHold(orderId);
    if (!hold) {
      throw new Error(`SettlementService: no Hold exists for order ${orderId}`);
    }
    return hold;
  }

  /**
   * RecordService's own doc comment: "Called after each order closes or
   * dispute resolves." A release and a dispute both change one or both
   * parties' TrackRecord-relevant history (disputeRate immediately; order
   * count and response times as more of the schema's gaps close -- see
   * prisma-record-repo.ts). Never let a failure here fail the settlement
   * transition that triggered it -- a stale TrackRecord is a staleness bug,
   * not a reason to leave a Hold stuck mid-transition.
   */
  async function recomputeBothParties(orderId: string): Promise<void> {
    try {
      const { buyerId, supplierId } = await repo.getOrderParties(orderId);
      await recordService.recompute(buyerId);
      await recordService.recompute(supplierId);
    } catch (err) {
      console.error(`SettlementService: TrackRecord recompute failed for order ${orderId}`, err);
    }
  }

  async function release(hold: HoldRecord): Promise<HoldRecord> {
    const movement = await payment.releaseHold({
      orderId: hold.orderId,
      amountPaise: hold.amountPaise,
    });
    const updated = await repo.updateHold(hold.orderId, {
      state: "RELEASED",
      releasedAt: movement.occurredAt,
    });
    await repo.appendSystemMessage(
      hold.orderId,
      `Hold released: ₹${rupees(hold.amountPaise)} paid out to the supplier (ref ${movement.providerRef}).`
    );
    // hold.released -- BRD Notification outbox table, supplier-facing.
    await repo.notify({
      orderId: hold.orderId,
      to: "SUPPLIER",
      templateKey: "hold.released",
      payload: { amountPaise: hold.amountPaise, providerRef: movement.providerRef },
      deepLink: `/orders/${hold.orderId}`,
    });
    await recomputeBothParties(hold.orderId);
    return updated;
  }

  return {
    async createHold(orderId, amountPaise) {
      const existing = await repo.getHold(orderId);
      if (existing) {
        throw new Error(`SettlementService: a Hold already exists for order ${orderId}`);
      }
      const hold = await repo.createHold({ orderId, amountPaise });
      await repo.appendSystemMessage(
        orderId,
        `Hold created for ₹${rupees(amountPaise)}, awaiting funding.`
      );
      return hold;
    },

    async fund(orderId) {
      const hold = await requireHold(orderId);
      if (hold.state !== "INITIATED") {
        throw new Error(
          `SettlementService: cannot fund order ${orderId} from state ${hold.state} (must be INITIATED)`
        );
      }
      const movement = await payment.fundHold({
        orderId,
        amountPaise: hold.amountPaise,
      });
      const autoReleaseAt = new Date(movement.occurredAt.getTime() + windowMs);
      const updated = await repo.updateHold(orderId, {
        state: "FUNDED",
        fundedAt: movement.occurredAt,
        autoReleaseAt,
      });
      await repo.appendSystemMessage(
        orderId,
        `Hold funded: ₹${rupees(hold.amountPaise)} (ref ${movement.providerRef}). ` +
          `Auto-releases at ${autoReleaseAt.toISOString()} unless delivery is confirmed or a dispute is raised first.`
      );
      // hold.funded -- BRD: "The highest-value message in the system", supplier-facing.
      await repo.notify({
        orderId,
        to: "SUPPLIER",
        templateKey: "hold.funded",
        payload: { amountPaise: hold.amountPaise, providerRef: movement.providerRef },
        deepLink: `/orders/${orderId}`,
      });
      return updated;
    },

    async confirmDelivery(orderId) {
      const hold = await requireHold(orderId);
      if (hold.state !== "FUNDED") {
        throw new Error(
          `SettlementService: cannot confirm delivery for order ${orderId} from state ${hold.state} (must be FUNDED)`
        );
      }
      const now = new Date();
      const confirmed = await repo.updateHold(orderId, {
        state: "DELIVERY_CONFIRMED",
        deliveryConfirmedAt: now,
      });
      await repo.appendSystemMessage(orderId, "Buyer confirmed delivery.");
      return release(confirmed);
    },

    async autoReleaseIfDue(orderId, now = new Date()) {
      const hold = await requireHold(orderId);
      if (hold.state !== "FUNDED") {
        // Already confirmed/released/disputed, or never funded -- nothing to do.
        return hold;
      }
      if (!hold.autoReleaseAt || now < hold.autoReleaseAt) {
        return hold; // not due yet
      }
      await repo.appendSystemMessage(
        orderId,
        "72-hour auto-release clock expired with no delivery confirmation or dispute."
      );
      return release(hold);
    },

    async dispute(orderId) {
      const hold = await requireHold(orderId);
      if (hold.state !== "FUNDED" && hold.state !== "DELIVERY_CONFIRMED") {
        throw new Error(
          `SettlementService: cannot dispute order ${orderId} from state ${hold.state}`
        );
      }
      const updated = await repo.updateHold(orderId, { state: "DISPUTED" });
      await repo.appendSystemMessage(orderId, "Hold disputed; funds frozen pending resolution.");
      // dispute.raised -- BRD Notification outbox table, supplier-facing.
      await repo.notify({
        orderId,
        to: "SUPPLIER",
        templateKey: "dispute.raised",
        payload: {},
        deepLink: `/orders/${orderId}`,
      });
      await recomputeBothParties(orderId);
      return updated;
    },
  };
}

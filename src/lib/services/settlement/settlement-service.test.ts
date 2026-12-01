import { beforeEach, describe, expect, it } from "vitest";
import { simulatedPaymentAdapter } from "@/lib/adapters/payment/simulated";
import { createSettlementService } from "./settlement-service";
import type { HoldRecord, SettlementRepo } from "./types";

function fakeRepo() {
  const holds = new Map<string, HoldRecord>();
  const systemMessages: { orderId: string; body: string }[] = [];
  const notifications: { orderId: string; to: "BUYER" | "SUPPLIER"; templateKey: string }[] = [];
  let nextId = 1;

  const repo: SettlementRepo = {
    async getHold(orderId) {
      return holds.get(orderId) ?? null;
    },
    async createHold({ orderId, amountPaise }) {
      const hold: HoldRecord = {
        id: `hold-${nextId++}`,
        orderId,
        state: "INITIATED",
        amountPaise,
        fundedAt: null,
        deliveryConfirmedAt: null,
        autoReleaseAt: null,
        releasedAt: null,
      };
      holds.set(orderId, hold);
      return hold;
    },
    async updateHold(orderId, patch) {
      const existing = holds.get(orderId);
      if (!existing) throw new Error("no such hold");
      const updated = { ...existing, ...patch };
      holds.set(orderId, updated);
      return updated;
    },
    async appendSystemMessage(orderId, body) {
      systemMessages.push({ orderId, body });
    },
    async notify({ orderId, to, templateKey }) {
      notifications.push({ orderId, to, templateKey });
    },
    async getOrderParties() {
      return { buyerId: BUYER_ID, supplierId: SUPPLIER_ID };
    },
  };

  return { repo, holds, systemMessages, notifications };
}

function fakeRecordService() {
  const recomputed: string[] = [];
  return {
    recordService: {
      async recompute(partyId: string) {
        recomputed.push(partyId);
        return {
          onTimeRate: 0,
          specMatchRate: 0,
          medianResponseHours: 0,
          disputeRate: 0,
          orderCount: 0,
        };
      },
    },
    recomputed,
  };
}

const BUYER_ID = "buyer-1";
const SUPPLIER_ID = "supplier-1";

describe("SettlementService", () => {
  let ctx: ReturnType<typeof fakeRepo>;
  let record: ReturnType<typeof fakeRecordService>;
  let service: ReturnType<typeof createSettlementService>;
  const ORDER_ID = "order-1";
  const AMOUNT_PAISE = 50_000_00;

  beforeEach(() => {
    ctx = fakeRepo();
    record = fakeRecordService();
    service = createSettlementService({
      repo: ctx.repo,
      payment: simulatedPaymentAdapter,
      recordService: record.recordService,
    });
  });

  it("walks INITIATED -> FUNDED -> DELIVERY_CONFIRMED -> RELEASED on delivery confirmation", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    await service.fund(ORDER_ID);
    const released = await service.confirmDelivery(ORDER_ID);

    expect(released.state).toBe("RELEASED");
    expect(released.deliveryConfirmedAt).not.toBeNull();
    expect(released.releasedAt).not.toBeNull();
    expect(ctx.systemMessages.map((m) => m.body).join(" | ")).toMatch(/released/i);
    // hold.funded fires on fund(), hold.released fires on the release this
    // confirmDelivery() triggers -- both supplier-facing per the BRD.
    expect(ctx.notifications.map((n) => n.templateKey)).toEqual([
      "hold.funded",
      "hold.released",
    ]);
    expect(ctx.notifications.every((n) => n.to === "SUPPLIER")).toBe(true);
    // RecordService.recompute fires for both parties once the order closes
    // (on release), not on funding -- see settlement-service.ts's
    // recomputeBothParties doc comment.
    expect(record.recomputed.sort()).toEqual([BUYER_ID, SUPPLIER_ID]);
  });

  it("auto-releases straight from FUNDED, skipping DELIVERY_CONFIRMED, once the clock is due", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    const funded = await service.fund(ORDER_ID);

    const notYet = await service.autoReleaseIfDue(ORDER_ID, funded.autoReleaseAt!);
    // exactly at the boundary: due (>=), so this call itself releases
    expect(notYet.state).toBe("RELEASED");
    expect(notYet.deliveryConfirmedAt).toBeNull();
    expect(ctx.notifications.map((n) => n.templateKey)).toEqual([
      "hold.funded",
      "hold.released",
    ]);
    expect(record.recomputed.sort()).toEqual([BUYER_ID, SUPPLIER_ID]);
  });

  it("does not auto-release before the clock is due", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    const funded = await service.fund(ORDER_ID);
    const before = new Date(funded.autoReleaseAt!.getTime() - 1000);

    const unchanged = await service.autoReleaseIfDue(ORDER_ID, before);
    expect(unchanged.state).toBe("FUNDED");
    expect(record.recomputed).toEqual([]);
  });

  it("freezes a FUNDED hold on dispute and blocks auto-release afterwards", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    const funded = await service.fund(ORDER_ID);
    const disputed = await service.dispute(ORDER_ID);
    expect(disputed.state).toBe("DISPUTED");

    const afterAttempt = await service.autoReleaseIfDue(
      ORDER_ID,
      new Date(funded.autoReleaseAt!.getTime() + 1)
    );
    expect(afterAttempt.state).toBe("DISPUTED");
    // No hold.released -- the dispute blocked auto-release, so only
    // hold.funded and dispute.raised fired.
    expect(ctx.notifications.map((n) => n.templateKey)).toEqual([
      "hold.funded",
      "dispute.raised",
    ]);
    // dispute() recomputes too -- disputeRate changes the moment a dispute
    // is raised, it doesn't wait for resolution.
    expect(record.recomputed.sort()).toEqual([BUYER_ID, SUPPLIER_ID]);
  });

  it("rejects funding a hold that is not INITIATED", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    await service.fund(ORDER_ID);
    await expect(service.fund(ORDER_ID)).rejects.toThrow(/INITIATED/);
  });

  it("rejects confirming delivery before funding", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    await expect(service.confirmDelivery(ORDER_ID)).rejects.toThrow(/FUNDED/);
  });

  it("rejects creating a second hold for the same order", async () => {
    await service.createHold(ORDER_ID, AMOUNT_PAISE);
    await expect(service.createHold(ORDER_ID, AMOUNT_PAISE)).rejects.toThrow(
      /already exists/
    );
  });
});

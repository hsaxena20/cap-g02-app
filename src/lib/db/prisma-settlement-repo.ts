import type { HoldRecord, SettlementRepo } from "@/lib/services/settlement/types";
import { prisma } from "./client";
import { notify } from "@/lib/services/notification/notify";

function toHoldRecord(row: {
  id: string;
  orderId: string;
  state: string;
  amountPaise: number;
  fundedAt: Date | null;
  deliveryConfirmedAt: Date | null;
  autoReleaseAt: Date | null;
  releasedAt: Date | null;
}): HoldRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    state: row.state as HoldRecord["state"],
    amountPaise: row.amountPaise,
    fundedAt: row.fundedAt,
    deliveryConfirmedAt: row.deliveryConfirmedAt,
    autoReleaseAt: row.autoReleaseAt,
    releasedAt: row.releasedAt,
  };
}

/**
 * The real, Postgres-backed implementation of SettlementRepo. Resolves
 * orderId -> threadId via Order.quoteId -> Quote.rfqInviteId ->
 * RfqInvite.threadId so SettlementService never needs to know that chain.
 */
export const prismaSettlementRepo: SettlementRepo = {
  async getHold(orderId) {
    const row = await prisma.hold.findUnique({ where: { orderId } });
    return row ? toHoldRecord(row) : null;
  },

  async createHold({ orderId, amountPaise }) {
    const row = await prisma.hold.create({
      data: { orderId, amountPaise, state: "INITIATED" },
    });
    return toHoldRecord(row);
  },

  async updateHold(orderId, patch) {
    const row = await prisma.hold.update({
      where: { orderId },
      data: patch,
    });
    return toHoldRecord(row);
  },

  async appendSystemMessage(orderId, body) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { quote: { select: { rfqInvite: { select: { threadId: true } } } } },
    });
    if (!order) {
      throw new Error(`prismaSettlementRepo: no order ${orderId} to attach a system message to`);
    }
    await prisma.message.create({
      data: {
        threadId: order.quote.rfqInvite.threadId,
        senderRole: "SYSTEM",
        senderId: "system",
        kind: "SYSTEM",
        body,
      },
    });
  },

  async notify({ orderId, to, templateKey, payload, deepLink }) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { buyerId: true, supplierId: true },
    });
    if (!order) {
      throw new Error(`prismaSettlementRepo: no order ${orderId} to notify about`);
    }
    const recipientUserId = to === "BUYER" ? order.buyerId : order.supplierId;
    await notify({ recipientUserId, templateKey, payload, deepLink });
  },

  async getOrderParties(orderId) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { buyerId: true, supplierId: true },
    });
    if (!order) {
      throw new Error(`prismaSettlementRepo: no order ${orderId} to resolve parties for`);
    }
    return order;
  },
};

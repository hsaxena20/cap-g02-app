import type { AccessRepo } from "@/lib/auth/types";
import { prisma } from "./client";

/**
 * The real, Postgres-backed implementation of AccessRepo. Kept to exactly
 * the lookups canAccess needs -- see src/lib/auth/types.ts for why this is
 * an interface rather than a direct Prisma import in the authorization code.
 */
export const prismaAccessRepo: AccessRepo = {
  async getRfq(rfqId) {
    return prisma.rfq.findUnique({
      where: { id: rfqId },
      select: { id: true, buyerId: true },
    });
  },

  async getRfqInvite(rfqInviteId) {
    return prisma.rfqInvite.findUnique({
      where: { id: rfqInviteId },
      select: { id: true, rfqId: true, supplierId: true },
    });
  },

  async getRfqInviteBySupplier(rfqId, supplierId) {
    return prisma.rfqInvite.findUnique({
      where: { rfqId_supplierId: { rfqId, supplierId } },
      select: { id: true },
    });
  },

  async getQuote(quoteId) {
    return prisma.quote.findUnique({
      where: { id: quoteId },
      select: { id: true, rfqInviteId: true },
    });
  },

  async getThread(threadId) {
    const invite = await prisma.rfqInvite.findUnique({
      where: { threadId },
      select: { threadId: true, rfqId: true, supplierId: true },
    });
    return invite;
  },

  async getOrder(orderId) {
    return prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, rfqId: true, buyerId: true, supplierId: true },
    });
  },

  async getDispute(disputeId) {
    return prisma.dispute.findUnique({
      where: { id: disputeId },
      select: { id: true, orderId: true },
    });
  },
};

import type { OrchestratorRepo } from "@/lib/services/orchestrator/types";
import { prisma } from "./client";

/** The real, Postgres-backed implementation of OrchestratorRepo. */
export const prismaOrchestratorRepo: OrchestratorRepo = {
  async getRfq(rfqId) {
    return prisma.rfq.findUnique({
      where: { id: rfqId },
      select: { id: true, status: true },
    });
  },

  async createInvites(rfqId, candidates) {
    const existing = await prisma.rfqInvite.findMany({
      where: { rfqId, supplierId: { in: candidates.map((c) => c.supplierId) } },
      select: { supplierId: true },
    });
    const alreadyInvited = new Set(existing.map((e) => e.supplierId));
    const toCreate = candidates.filter((c) => !alreadyInvited.has(c.supplierId));

    const created: { rfqInviteId: string; supplierId: string }[] = [];
    for (const candidate of toCreate) {
      const invite = await prisma.rfqInvite.create({
        data: {
          rfqId,
          supplierId: candidate.supplierId,
          rankReason: candidate.rankReason,
        },
        select: { id: true, supplierId: true },
      });
      created.push({ rfqInviteId: invite.id, supplierId: invite.supplierId });
    }
    return created;
  },

  async setRfqStatus(rfqId, status) {
    await prisma.rfq.update({ where: { id: rfqId }, data: { status } });
  },

  async createInviteNotification(supplierId, rfqId, rfqInviteId) {
    const notification = await prisma.notification.create({
      data: {
        recipientUserId: supplierId,
        channel: "IN_APP",
        templateKey: "rfq.invited",
        payload: { rfqId, rfqInviteId },
        deepLink: `/rfqs/${rfqId}/invites/${rfqInviteId}`,
      },
    });
    return {
      id: notification.id,
      channel: notification.channel,
      recipientUserId: notification.recipientUserId,
      templateKey: notification.templateKey,
      payload: notification.payload,
      deepLink: notification.deepLink,
    };
  },

  async markNotificationState(notificationId, state) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: { state, sentAt: state === "SENT" ? new Date() : undefined },
    });
  },
};

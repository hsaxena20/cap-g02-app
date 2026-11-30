import type { ChaseRepo, PendingInvite } from "@/lib/services/chase/types";
import { prisma } from "./client";
import { notify } from "@/lib/services/notification/notify";

/**
 * The real, Postgres-backed implementation of ChaseRepo. "Pending" means
 * no response has been recorded yet and the invite hasn't already been
 * written off (RfqInvite.chaseCount/lastChasedAt track the chase history --
 * see the schema comment on those fields).
 */
export const prismaChaseRepo: ChaseRepo = {
  async getPendingInvites(): Promise<PendingInvite[]> {
    const invites = await prisma.rfqInvite.findMany({
      where: {
        status: { in: ["INVITED", "VIEWED"] },
        respondedAt: null,
      },
      select: {
        id: true,
        rfqId: true,
        invitedAt: true,
        lastChasedAt: true,
      },
    });

    return invites.map((invite) => ({
      rfqInviteId: invite.id,
      rfqId: invite.rfqId,
      invitedAt: invite.invitedAt,
      chasedAt: invite.lastChasedAt ? [invite.lastChasedAt] : [],
    }));
  },

  async recordChase(rfqInviteId, at) {
    await prisma.rfqInvite.update({
      where: { id: rfqInviteId },
      data: { chaseCount: { increment: 1 }, lastChasedAt: at },
    });
  },

  async markNoResponse(rfqInviteId) {
    await prisma.rfqInvite.update({
      where: { id: rfqInviteId },
      data: { status: "NO_RESPONSE", respondedAt: new Date() },
    });
  },

  async notifyChase(rfqInviteId) {
    const invite = await prisma.rfqInvite.findUnique({
      where: { id: rfqInviteId },
      select: { rfqId: true, supplierId: true },
    });
    if (!invite) return; // invite was deleted between decide() and here -- nothing to notify about
    await notify({
      recipientUserId: invite.supplierId,
      templateKey: "rfq.chase",
      payload: { rfqId: invite.rfqId },
      deepLink: `/supplier/invites/${rfqInviteId}`,
    });
  },
};

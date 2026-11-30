import type { RecordRepo, Role, TrackRecordInputs } from "@/lib/services/record/types";
import { prisma } from "./client";

/**
 * The real, Postgres-backed implementation of RecordRepo.
 *
 * Honest gap: the current schema (schema.prisma) has no promised-vs-actual
 * delivery date on Order, and no buyer-confirmed "matched the spec card"
 * flag distinct from a Dispute. So onTime and specMatched are reported as
 * `null` (unknown) for every order below rather than guessed from Dispute
 * rows, whose specField may name something unrelated to delivery timing or
 * spec conformance -- computeTrackRecord already excludes `null` entries
 * from those two rates rather than treating them as failures. Making these
 * real needs two schema additions (Order.promisedDeliveryDate /
 * actualDeliveryDate) and a buyer confirmation step; tracked as follow-up,
 * not invented here.
 *
 * `disputed` and response-time-for-suppliers (RfqInvite.invitedAt ->
 * respondedAt) ARE cleanly derivable from the current schema and are
 * computed for real below.
 */
export const prismaRecordRepo: RecordRepo = {
  async gatherInputs(partyId: string): Promise<TrackRecordInputs> {
    const user = await prisma.user.findUnique({
      where: { id: partyId },
      select: { role: true },
    });
    if (!user) {
      throw new Error(`prismaRecordRepo: no user ${partyId}`);
    }
    const partyRole = user.role as Role;

    const orders = await prisma.order.findMany({
      where: partyRole === "SUPPLIER" ? { supplierId: partyId } : { buyerId: partyId },
      select: { id: true, disputes: { select: { id: true } } },
    });

    const responseHours: number[] =
      partyRole === "SUPPLIER"
        ? (
            await prisma.rfqInvite.findMany({
              where: { supplierId: partyId, respondedAt: { not: null } },
              select: { invitedAt: true, respondedAt: true },
            })
          ).map(
            (invite) =>
              (invite.respondedAt!.getTime() - invite.invitedAt.getTime()) / (1000 * 60 * 60)
          )
        : []; // buyer response-time has no defined meaning yet -- see file comment

    return {
      partyId,
      partyRole,
      orders: orders.map((o) => ({
        orderId: o.id,
        onTime: null, // schema gap -- see file comment
        specMatched: null, // schema gap -- see file comment
        disputed: o.disputes.length > 0,
      })),
      responseHours,
    };
  },

  async writeTrackRecord(partyId, partyRole, computation) {
    const row = await prisma.trackRecord.create({
      data: {
        partyId,
        partyRole,
        onTimeRate: computation.onTimeRate,
        specMatchRate: computation.specMatchRate,
        medianResponseHours: computation.medianResponseHours,
        disputeRate: computation.disputeRate,
        orderCount: computation.orderCount,
      },
      select: { id: true },
    });
    return row;
  },
};

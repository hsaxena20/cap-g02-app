import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { settlementService } from "@/lib/system";
import type { NormalisedSpecCard } from "@/lib/agents/spec-card";
import { computeLandedCostPaise, classifyAgainstAcceptedBand } from "@/lib/landed-cost";
import { notify } from "@/lib/services/notification/notify";

/**
 * POST /api/rfqs/[rfqId]/orders -- body { quoteId }. The buyer's own
 * acceptance of one supplier's quote. This is the moment "no agent ever
 * selects a supplier on the buyer's behalf" matters most: this route only
 * ever runs from a human POSTing a specific quoteId they chose, never from
 * anything NegotiationAgent or MatchAgent produced on its own.
 *
 * Creates the Order and hands off to SettlementService.createHold --
 * nothing here touches Hold directly.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ rfqId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { rfqId } = await params;

  const access = await canAccess(actor, { type: "RFQ", rfqId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.quoteId !== "string") {
    return badRequest("quoteId is required");
  }

  const quote = await prisma.quote.findUnique({
    where: { id: body.quoteId },
    include: { rfqInvite: true },
  });
  if (!quote || quote.rfqInvite.rfqId !== rfqId) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (quote.status !== "ACTIVE") {
    return badRequest(`quote ${quote.id} is not ACTIVE (status: ${quote.status})`);
  }

  const rfq = await prisma.rfq.findUniqueOrThrow({ where: { id: rfqId } });
  const specCard = rfq.specCard as unknown as NormalisedSpecCard;
  const qty = specCard?.quantity?.value ?? 0;
  const amountPaise = qty * quote.ratePaise + quote.freightAmountPaise;

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        rfqId,
        quoteId: quote.id,
        buyerId: actor.userId,
        supplierId: quote.rfqInvite.supplierId,
        poNumber: `PO-${randomUUID().slice(0, 8).toUpperCase()}`,
        amountPaise,
        status: "CREATED",
      },
    });
    await tx.quote.update({ where: { id: quote.id }, data: { status: "ACCEPTED" } });
    await tx.rfqInvite.update({ where: { id: quote.rfqInviteId }, data: { status: "ACCEPTED" } });
    await tx.rfq.update({ where: { id: rfqId }, data: { status: "ORDERED" } });

    // The BRD's own demo script: "PO is generated and the remaining invites
    // close." Only invites still genuinely open (INVITED/VIEWED/QUOTED) are
    // closed here -- one already DECLINED or NO_RESPONSE keeps that more
    // specific terminal reason rather than being overwritten. Per the third
    // invariant, the notice posted to each closed invite's own thread names
    // no price and no winner -- a losing supplier learns only that this RFQ
    // was decided, never who won or at what rate.
    //
    // FR-S11: a supplier who DID quote also gets the one pricing signal the
    // BRD allows -- whether his landed cost was INSIDE or ABOVE the
    // accepted band (lib/landed-cost.ts). A supplier who never quoted
    // (INVITED/VIEWED) has no rate to classify, so gets the base notice
    // only.
    const others = await tx.rfqInvite.findMany({
      where: { rfqId, id: { not: quote.rfqInviteId }, status: { in: ["INVITED", "VIEWED", "QUOTED"] } },
      select: {
        id: true,
        threadId: true,
        supplierId: true,
        quotes: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    const acceptedLandedCostPaise = qty > 0 ? computeLandedCostPaise(quote, qty) : null;
    // Collected here and dispatched after the transaction commits -- see
    // the notify() calls below. Carries only what quote.not_selected is
    // allowed to say (band, never a price or winner identity).
    const losersToNotify: { supplierId: string; band: string | null }[] = [];
    for (const other of others) {
      await tx.rfqInvite.update({ where: { id: other.id }, data: { status: "CLOSED_NOT_SELECTED" } });
      const losingQuote = other.quotes[0];
      let body = "This RFQ has been awarded to another supplier. Thank you for your quote.";
      let band: string | null = null;
      if (losingQuote && acceptedLandedCostPaise !== null) {
        const losingLandedCostPaise = computeLandedCostPaise(losingQuote, qty);
        band = classifyAgainstAcceptedBand(losingLandedCostPaise, acceptedLandedCostPaise);
        body += ` Your rate was ${band} the accepted band.`;
      }
      await tx.message.create({
        data: {
          threadId: other.threadId,
          senderRole: "SYSTEM",
          senderId: "system",
          kind: "SYSTEM",
          body,
        },
      });
      losersToNotify.push({ supplierId: other.supplierId, band });
    }

    return { created, losersToNotify };
  });

  const hold = await settlementService.createHold(order.created.id, amountPaise);

  // order.placed -- BRD Notification outbox table, supplier-facing (the winner).
  await notify({
    recipientUserId: order.created.supplierId,
    templateKey: "order.placed",
    payload: { orderId: order.created.id, rfqId },
    deepLink: `/orders/${order.created.id}`,
  });
  // quote.not_selected -- BRD: "Carries INSIDE or ABOVE only." Every closed
  // invite gets this; the band is present only for those who quoted.
  for (const loser of order.losersToNotify) {
    await notify({
      recipientUserId: loser.supplierId,
      templateKey: "quote.not_selected",
      payload: { rfqId, band: loser.band },
      deepLink: `/supplier`,
    });
  }

  return NextResponse.json({ order: order.created, hold }, { status: 201 });
}

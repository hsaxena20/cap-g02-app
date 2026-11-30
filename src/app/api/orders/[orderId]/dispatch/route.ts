import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { notify } from "@/lib/services/notification/notify";

/**
 * POST /api/orders/[orderId]/dispatch -- body { invoiceNumber, ewayBillNumber }.
 * The supplier's own dispatch bookkeeping (BRD demo step: "D marks dispatch
 * with invoice and e-way bill numbers"). This is separate from the Hold --
 * SettlementService owns every Hold transition and nothing else does, but
 * dispatch is Order/shipment bookkeeping, not a money movement, so it's
 * fine to write here directly.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "SUPPLIER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { orderId } = await params;

  const access = await canAccess(actor, { type: "ORDER", orderId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.invoiceNumber !== "string" || typeof body.ewayBillNumber !== "string") {
    return badRequest("invoiceNumber and ewayBillNumber are required");
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { quote: { include: { rfqInvite: true } } },
  });
  if (!order) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (order.status !== "CREATED") {
    return badRequest(`order ${orderId} cannot be dispatched from status ${order.status} (must be CREATED)`);
  }

  const now = new Date();
  const [updated] = await prisma.$transaction([
    prisma.order.update({
      where: { id: orderId },
      data: {
        status: "DISPATCHED",
        invoiceNumber: body.invoiceNumber,
        ewayBillNumber: body.ewayBillNumber,
        dispatchedAt: now,
      },
    }),
    prisma.message.create({
      data: {
        threadId: order.quote.rfqInvite.threadId,
        senderRole: "SYSTEM",
        senderId: "system",
        kind: "SYSTEM",
        body: `Dispatched. Invoice ${body.invoiceNumber}, e-way bill ${body.ewayBillNumber}.`,
      },
    }),
  ]);

  // order.dispatched -- BRD Notification outbox table, buyer-facing.
  await notify({
    recipientUserId: order.buyerId,
    templateKey: "order.dispatched",
    payload: { orderId, invoiceNumber: body.invoiceNumber, ewayBillNumber: body.ewayBillNumber },
    deepLink: `/orders/${orderId}`,
  });

  return NextResponse.json(updated);
}

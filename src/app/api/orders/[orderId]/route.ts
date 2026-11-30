import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/orders/[orderId] -- the order, its hold, quote, rfq and any disputes. canAccess enforces that only the two parties on the order may read it. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { orderId } = await params;

  const access = await canAccess(actor, { type: "ORDER", orderId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      hold: true,
      quote: true,
      rfq: true,
      disputes: { orderBy: { id: "desc" } },
      buyer: { select: { name: true, buyerProfile: { select: { businessName: true } } } },
      supplier: { select: { name: true, supplierProfile: { select: { businessName: true } } } },
    },
  });
  if (!order) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json(order);
}

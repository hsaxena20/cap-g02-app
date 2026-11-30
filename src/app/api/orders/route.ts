import { NextResponse } from "next/server";
import { getCurrentActor } from "@/lib/api/current-actor";
import { unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/**
 * GET /api/orders -- the signed-in actor's own orders (buyer or supplier
 * side), newest first. Includes the supplier's business name so a buyer's
 * order history can show who it was with (FR-B14, "Reorder from
 * history") without a second round trip.
 */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();

  const where = actor.role === "BUYER" ? { buyerId: actor.userId } : { supplierId: actor.userId };
  const orders = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      hold: true,
      rfq: { select: { specCard: true } },
      supplier: { select: { supplierProfile: { select: { businessName: true } } } },
    },
  });
  return NextResponse.json(orders);
}

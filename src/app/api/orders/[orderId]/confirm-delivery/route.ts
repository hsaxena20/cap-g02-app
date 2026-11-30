import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { settlementService } from "@/lib/system";

/** POST /api/orders/[orderId]/confirm-delivery -- the buyer's own confirmation, one of the two release triggers the BRD names (the other being the 72h clock). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { orderId } = await params;

  const access = await canAccess(actor, { type: "HOLD", orderId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  try {
    const hold = await settlementService.confirmDelivery(orderId);
    return NextResponse.json(hold);
  } catch (err) {
    return badRequest(err instanceof Error ? err.message : "could not confirm delivery");
  }
}

import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { settlementService } from "@/lib/system";

/**
 * POST /api/orders/[orderId]/dispute -- body { specField, description }.
 * Per canAccess's own checkDispute comment, the BRD names only the buyer
 * raising a dispute (FR-B13); this route enforces that role check itself,
 * since the ORDER-resource canAccess check below only confirms the actor is
 * a party on the order, not which party may create one.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { orderId } = await params;

  const access = await canAccess(actor, { type: "ORDER", orderId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.specField !== "string" || typeof body.description !== "string") {
    return badRequest("specField and description are required");
  }

  const dispute = await prisma.dispute.create({
    data: {
      orderId,
      raisedByUserId: actor.userId,
      specField: body.specField,
      description: body.description,
    },
  });
  const hold = await settlementService.dispute(orderId);

  return NextResponse.json({ dispute, hold }, { status: 201 });
}

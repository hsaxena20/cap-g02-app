import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/**
 * GET /api/rfqs/[rfqId]/comparison -- the buyer's own cross-supplier
 * comparison view. This is the ONE place more than one supplier's quote is
 * readable in a single response, per canAccess's own RFQ_COMPARISON
 * resource type -- a supplier can never reach this route (NOT_FOUND).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ rfqId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { rfqId } = await params;

  const access = await canAccess(
    actor,
    { type: "RFQ_COMPARISON", rfqId },
    "READ",
    prismaAccessRepo
  );
  if (!access.allowed) return accessDenied(access);

  const invites = await prisma.rfqInvite.findMany({
    where: { rfqId },
    select: {
      id: true,
      status: true,
      rankReason: true,
      declineReason: true,
      supplier: { select: { businessName: true, city: true } },
      quotes: {
        where: { status: { in: ["ACTIVE", "ACCEPTED"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  return NextResponse.json(invites);
}

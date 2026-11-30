import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import type { NormalisedSpecCard } from "@/lib/agents/spec-card";
import { computeLandedCostPaise, rankByLandedCost } from "@/lib/landed-cost";
import { computeSpecDeviations } from "@/lib/spec-deviations";

/**
 * GET /api/rfqs/[rfqId]/comparison -- the buyer's own cross-supplier
 * comparison view. This is the ONE place more than one supplier's quote is
 * readable in a single response, per canAccess's own RFQ_COMPARISON
 * resource type -- a supplier can never reach this route (NOT_FOUND).
 *
 * Per FR-B8, quotes are ranked on landed cost, never on raw rate -- see
 * lib/landed-cost.ts for the formula. landedCostPaise/isLowestLandedCost
 * are attached only to rows that have a current (ACTIVE/ACCEPTED) quote;
 * a row with no quote has nothing to rank. specDeviations (FR-B8's second
 * half, lib/spec-deviations.ts) lists the spec-card fields, if any, the
 * quote's own stated numbers differ on.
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

  const rfq = await prisma.rfq.findUnique({ where: { id: rfqId }, select: { specCard: true } });
  const specCard = rfq?.specCard as unknown as NormalisedSpecCard | null;
  const quantity = specCard?.quantity?.value ?? null;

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

  const withLandedCost = invites.map((invite) => {
    const quote = invite.quotes[0];
    const specDeviations = quote && specCard ? computeSpecDeviations(quote, specCard) : [];
    if (!quote || quantity === null || quantity <= 0) {
      return {
        ...invite,
        landedCostPaise: null as number | null,
        isLowestLandedCost: false,
        specDeviations,
      };
    }
    return {
      ...invite,
      landedCostPaise: computeLandedCostPaise(quote, quantity),
      isLowestLandedCost: false,
      specDeviations,
    };
  });

  const ranked = rankByLandedCost(
    withLandedCost.filter(
      (row): row is typeof row & { landedCostPaise: number } => row.landedCostPaise !== null
    )
  );
  const rankedById = new Map(ranked.map((row) => [row.id, row.isLowestLandedCost]));

  const result = withLandedCost
    .map((row) => ({ ...row, isLowestLandedCost: rankedById.get(row.id) ?? false }))
    // Lowest landed cost first; rows with no quote (nothing to rank) keep
    // their original order at the end.
    .sort((a, b) => {
      if (a.landedCostPaise === null && b.landedCostPaise === null) return 0;
      if (a.landedCostPaise === null) return 1;
      if (b.landedCostPaise === null) return -1;
      return a.landedCostPaise - b.landedCostPaise;
    });

  return NextResponse.json(result);
}

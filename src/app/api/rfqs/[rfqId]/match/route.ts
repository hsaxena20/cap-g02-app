import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { agentAdapter } from "@/lib/system";
import type { NormalisedSpecCard } from "@/lib/agents/spec-card";
import type { MatchAgentInput, MatchAgentOutput, MatchCandidate } from "@/lib/agents/match-agent";

/**
 * POST /api/rfqs/[rfqId]/match -- runs MatchAgent against the seeded
 * supplier catalogue for this RFQ's product type. Returns a shortlist
 * SUGGESTION only: nothing here invites anyone. The buyer reviews it and
 * calls /invite with the subset they actually approve -- see MatchAgent's
 * own comment on why gateRequired is always true for this agent.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ rfqId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { rfqId } = await params;

  const access = await canAccess(actor, { type: "RFQ", rfqId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const rfq = await prisma.rfq.findUnique({ where: { id: rfqId } });
  if (!rfq) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const specCard = rfq.specCard as unknown as NormalisedSpecCard;
  if (!specCard?.productType) {
    return badRequest("RFQ has no spec card yet -- call /draft first");
  }

  const suppliers = await prisma.supplierProfile.findMany({
    where: { productTypes: { has: specCard.productType } },
    select: { userId: true, businessName: true, city: true, productTypes: true, minOrderQty: true },
  });

  // Each candidate's most recent TrackRecord, if RecordService has ever
  // computed one for them -- see MatchCandidate's own comment on why only
  // disputeRate/medianResponseHours/orderCount are read here, never
  // onTimeRate/specMatchRate. TrackRecord rows aren't upserted (recompute
  // appends a new row each time, so history is kept), so "current" means
  // the latest by computedAt per party.
  const trackRecords = await Promise.all(
    suppliers.map((s) =>
      prisma.trackRecord.findFirst({
        where: { partyId: s.userId },
        orderBy: { computedAt: "desc" },
        select: { disputeRate: true, medianResponseHours: true, orderCount: true },
      })
    )
  );
  const trackRecordBySupplierId = new Map(
    suppliers.map((s, i) => [s.userId, trackRecords[i]] as const)
  );

  const candidates: MatchCandidate[] = suppliers.map((s) => ({
    supplierId: s.userId,
    businessName: s.businessName,
    city: s.city,
    productTypes: s.productTypes,
    minOrderQty: s.minOrderQty,
    trackRecord: trackRecordBySupplierId.get(s.userId) ?? undefined,
  }));

  const run = await agentAdapter.run<MatchAgentInput, MatchAgentOutput>({
    agentName: "MatchAgent",
    rfqId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    input: { specCard, candidates },
  });

  // MatchAgentOutput itself only ever carries supplierId + rankReason (the
  // agent is never shown anything it could use to invent a display name --
  // see MatchCandidate). The route is free to decorate the response with
  // the candidate details the buyer needs to actually read a shortlist,
  // since that's display-only enrichment, not a change to what the agent
  // decided or was allowed to see.
  const candidatesById = new Map(candidates.map((c) => [c.supplierId, c]));
  const shortlist = run.output.shortlist.map((item) => ({
    ...item,
    businessName: candidatesById.get(item.supplierId)?.businessName ?? null,
    city: candidatesById.get(item.supplierId)?.city ?? null,
    minOrderQty: candidatesById.get(item.supplierId)?.minOrderQty ?? null,
  }));

  return NextResponse.json({ shortlist });
}

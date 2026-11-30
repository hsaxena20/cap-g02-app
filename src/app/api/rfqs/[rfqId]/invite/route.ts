import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { orchestratorService } from "@/lib/system";

/**
 * POST /api/rfqs/[rfqId]/invite -- body { candidates: { supplierId, rankReason }[] }.
 * This is the buyer's own approval of (a subset of) /match's shortlist --
 * the human gate MatchAgent's output requires. OrchestratorService does the
 * actual fan-out and moves the RFQ DRAFT -> OPEN.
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
  if (!body || !Array.isArray(body.candidates)) {
    return badRequest("candidates is required");
  }
  for (const c of body.candidates) {
    if (typeof c.supplierId !== "string" || typeof c.rankReason !== "string") {
      return badRequest("each candidate needs a supplierId and a rankReason");
    }
  }

  try {
    const result = await orchestratorService.openRfq(rfqId, body.candidates);
    return NextResponse.json(result);
  } catch (err) {
    return badRequest(err instanceof Error ? err.message : "could not open RFQ");
  }
}

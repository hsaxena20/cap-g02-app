import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { agentAdapter } from "@/lib/system";
import type { NormalisedSpecCard } from "@/lib/agents/spec-card";
import type { RequirementAgentOutput } from "@/lib/agents/requirement-agent";

/**
 * POST /api/rfqs/[rfqId]/draft -- body { rawText }. Runs NormaliseAgent then
 * RequirementAgent, persists the resulting spec card onto the RFQ, and
 * returns the buyer-facing summary + clarifying questions + whether it's
 * ready to publish (computed from the spec card, not the model -- see
 * RequirementAgent's own comment).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ rfqId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { rfqId } = await params;

  const access = await canAccess(actor, { type: "RFQ", rfqId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.rawText !== "string" || body.rawText.trim().length === 0) {
    return badRequest("rawText is required");
  }

  const normaliseRun = await agentAdapter.run<{ rawText: string }, NormalisedSpecCard>({
    agentName: "NormaliseAgent",
    rfqId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    input: { rawText: body.rawText },
  });

  const requirementRun = await agentAdapter.run<
    { rawText: string; normalised: NormalisedSpecCard },
    RequirementAgentOutput
  >({
    agentName: "RequirementAgent",
    rfqId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    input: { rawText: body.rawText, normalised: normaliseRun.output },
  });

  const rfq = await prisma.rfq.update({
    where: { id: rfqId },
    data: { specCard: normaliseRun.output as object },
  });

  return NextResponse.json({
    rfq,
    specCard: normaliseRun.output,
    ...requirementRun.output,
  });
}

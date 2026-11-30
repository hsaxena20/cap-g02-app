import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { agentAdapter } from "@/lib/system";
import type { NegotiationAgentInput, NegotiationAgentOutput } from "@/lib/agents/negotiation-agent";

function summariseQuote(quote: {
  ratePaise: number;
  rateUom: string;
  freightAmountPaise: number;
  freightBasis: string;
  paymentTermsDays: number;
  gstBasisPoints: number;
}): string {
  return (
    `₹${(quote.ratePaise / 100).toFixed(2)}/${quote.rateUom}, ` +
    `freight ₹${(quote.freightAmountPaise / 100).toFixed(2)} (${quote.freightBasis.replaceAll("_", " ").toLowerCase()}), ` +
    `${quote.paymentTermsDays} days credit, GST ${(quote.gstBasisPoints / 100).toFixed(2)}%`
  );
}

/**
 * POST /api/invites/[inviteId]/negotiate -- body { buyerGoal }. Drafts a
 * counter-offer message for the BUYER to review, edit and send via /counter
 * -- NegotiationAgent's own output is never persisted as a sent message by
 * this route (AgentRun.gateRequired is always true for this agent; see its
 * own comment). This is purely the "agent drafts" half of the BRD's
 * "the agent drafts, the buyer edits and sends" step.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ inviteId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { inviteId } = await params;

  const access = await canAccess(actor, { type: "RFQ_INVITE", rfqInviteId: inviteId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.buyerGoal !== "string" || body.buyerGoal.trim().length === 0) {
    return badRequest("buyerGoal is required");
  }

  const invite = await prisma.rfqInvite.findUnique({
    where: { id: inviteId },
    include: { quotes: { where: { status: "ACTIVE" }, take: 1 } },
  });
  if (!invite) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const latestQuote = invite.quotes[0];
  if (!latestQuote) {
    return badRequest("this invite has no active quote to negotiate against yet");
  }

  const run = await agentAdapter.run<NegotiationAgentInput, NegotiationAgentOutput>({
    agentName: "NegotiationAgent",
    rfqId: invite.rfqId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    input: { latestQuoteSummary: summariseQuote(latestQuote), buyerGoal: body.buyerGoal },
  });

  return NextResponse.json(run.output);
}

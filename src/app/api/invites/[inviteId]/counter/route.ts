import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/**
 * POST /api/invites/[inviteId]/counter -- body { body }. The buyer's own
 * edited counter-offer text (typically starting from /negotiate's draft),
 * sent as a COUNTER_OFFER message. Submitting this form is the buyer's
 * approval to send it, same pattern as the supplier's /quote route:
 * draftedByAgent is set whenever the text plausibly came from a draft, but
 * what actually gets persisted and sent is exactly what the buyer typed
 * here, never NegotiationAgent's raw output directly.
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

  const access = await canAccess(actor, { type: "RFQ_INVITE", rfqInviteId: inviteId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.body !== "string" || body.body.trim().length === 0) {
    return badRequest("body is required");
  }

  const invite = await prisma.rfqInvite.findUnique({ where: { id: inviteId } });
  if (!invite) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const message = await prisma.message.create({
    data: {
      threadId: invite.threadId,
      senderRole: "BUYER",
      senderId: actor.userId,
      kind: "COUNTER_OFFER",
      body: body.body,
      draftedByAgent: Boolean(body.draftedByAgent),
      approvedByUserId: actor.userId,
    },
  });

  return NextResponse.json(message, { status: 201 });
}

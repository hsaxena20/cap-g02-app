import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { agentAdapter } from "@/lib/system";
import { notify } from "@/lib/services/notification/notify";
import type {
  QuoteComposerAgentInput,
  QuoteComposerAgentOutput,
} from "@/lib/agents/quote-composer-agent";

const VALID_FREIGHT_BASIS = ["EX_WORKS", "FOR_DESTINATION", "DELIVERED"] as const;
type FreightBasis = (typeof VALID_FREIGHT_BASIS)[number];

/**
 * POST /api/invites/[inviteId]/quote -- body: the supplier's own price
 * numbers (ratePaise, rateUom, freightAmountPaise, freightBasis,
 * paymentTermsDays, gstBasisPoints, notes?), plus two optional spec
 * fields (quotedGsm, quotedQuantity) the supplier states ONLY when their
 * quote deviates from the RFQ's spec card -- left out or null means "I'm
 * quoting exactly what was asked for." See lib/spec-deviations.ts for how
 * these are compared against the spec card on the comparison board
 * (FR-B8's second half). The numbers in this request body ARE the quote
 * -- QuoteComposerAgent only writes the message around them (and the
 * handler verifies it didn't change them; see that module). Submitting
 * this form IS the supplier's approval to send: there is no separate
 * agent-authored price anywhere in this path for a human to approve
 * after the fact.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ inviteId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "SUPPLIER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { inviteId } = await params;

  const access = await canAccess(
    actor,
    { type: "RFQ_INVITE", rfqInviteId: inviteId },
    "WRITE",
    prismaAccessRepo
  );
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  const required = [
    "ratePaise",
    "rateUom",
    "freightAmountPaise",
    "freightBasis",
    "paymentTermsDays",
    "gstBasisPoints",
  ];
  if (!body || required.some((key) => body[key] === undefined)) {
    return badRequest(`missing one of: ${required.join(", ")}`);
  }
  if (!VALID_FREIGHT_BASIS.includes(body.freightBasis)) {
    return badRequest(`freightBasis must be one of: ${VALID_FREIGHT_BASIS.join(", ")}`);
  }
  const freightBasis = body.freightBasis as FreightBasis;

  const quotedGsm =
    body.quotedGsm === undefined || body.quotedGsm === null || body.quotedGsm === ""
      ? null
      : Number(body.quotedGsm);
  const quotedQuantity =
    body.quotedQuantity === undefined || body.quotedQuantity === null || body.quotedQuantity === ""
      ? null
      : Number(body.quotedQuantity);
  if (quotedGsm !== null && !Number.isFinite(quotedGsm)) {
    return badRequest("quotedGsm must be a number");
  }
  if (quotedQuantity !== null && !Number.isFinite(quotedQuantity)) {
    return badRequest("quotedQuantity must be a number");
  }

  const invite = await prisma.rfqInvite.findUnique({
    where: { id: inviteId },
    include: { rfq: { select: { buyerId: true } } },
  });
  if (!invite) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const input: QuoteComposerAgentInput = {
    ratePaise: body.ratePaise,
    rateUom: body.rateUom,
    freightAmountPaise: body.freightAmountPaise,
    freightBasis,
    paymentTermsDays: body.paymentTermsDays,
    gstBasisPoints: body.gstBasisPoints,
    notes: body.notes,
  };

  let composed: QuoteComposerAgentOutput;
  try {
    const run = await agentAdapter.run<QuoteComposerAgentInput, QuoteComposerAgentOutput>({
      agentName: "QuoteComposerAgent",
      rfqId: invite.rfqId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      input,
    });
    composed = run.output;
  } catch (err) {
    // QuoteComposerAgent throws if the model altered the supplier's own
    // numbers -- surface that as a 502 (upstream/model fault), never
    // silently fall back to using the numbers anyway.
    return NextResponse.json(
      { error: "QUOTE_COMPOSE_FAILED", message: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    );
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    // A revised quote (e.g. after a buyer counter-offer) supersedes the
    // previous one rather than coexisting with it as a second ACTIVE row --
    // the comparison board and /orders both assume at most one ACTIVE quote
    // per invite.
    await tx.quote.updateMany({
      where: { rfqInviteId: inviteId, status: "ACTIVE" },
      data: { status: "SUPERSEDED" },
    });
    const quote = await tx.quote.create({
      data: {
        rfqInviteId: inviteId,
        ratePaise: input.ratePaise,
        rateUom: input.rateUom,
        freightAmountPaise: input.freightAmountPaise,
        freightBasis,
        paymentTermsDays: input.paymentTermsDays,
        gstBasisPoints: input.gstBasisPoints,
        notes: input.notes,
        quotedGsm,
        quotedQuantity,
        validUntil: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const message = await tx.message.create({
      data: {
        threadId: invite.threadId,
        senderRole: "SUPPLIER",
        senderId: actor.userId,
        kind: "QUOTE",
        body: composed.draftMessage,
        draftedByAgent: true,
        approvedByUserId: actor.userId, // submitting this form is the approval
      },
    });
    await tx.rfqInvite.update({
      where: { id: inviteId },
      data: { status: "QUOTED", respondedAt: now },
    });
    return { quote, message };
  });

  // quote.received -- BRD Notification outbox table, buyer-facing.
  await notify({
    recipientUserId: invite.rfq.buyerId,
    templateKey: "quote.received",
    payload: { rfqId: invite.rfqId, rfqInviteId: inviteId, quoteId: result.quote.id },
    deepLink: `/buyer/rfqs/${invite.rfqId}`,
  });

  return NextResponse.json(result, { status: 201 });
}

import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { orchestratorService } from "@/lib/system";

const VALID_MODES = ["SAME_SUPPLIER", "FRESH_SHORTLIST"] as const;
type ReorderMode = (typeof VALID_MODES)[number];

/**
 * POST /api/orders/[orderId]/reorder -- FR-B14, "Reorder from history":
 * "'Same again' creates a new RFQ pre-filled with the same spec card, and
 * offers either the same supplier or a fresh shortlist." Body:
 * { mode: "SAME_SUPPLIER" | "FRESH_SHORTLIST" }.
 *
 * The new RFQ's spec card is copied straight from the original order's
 * RFQ -- no RequirementAgent/NormaliseAgent call, since it's already
 * structured and was already confirmed once by this same buyer.
 *
 * SAME_SUPPLIER invites that one supplier immediately, via
 * OrchestratorService.openRfq -- the same deterministic fan-out every
 * other invite goes through, not a new path. This is the buyer's own
 * explicit choice of who to invite ("same again"), not MatchAgent acting
 * on his behalf, so it doesn't touch the "no agent selects a supplier"
 * invariant.
 *
 * FRESH_SHORTLIST leaves the new RFQ in DRAFT with its spec card already
 * populated; the buyer lands on its page (which treats a pre-filled spec
 * card the same whether it came from NormaliseAgent or from here) and
 * runs the ordinary find-suppliers flow from there.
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

  const access = await canAccess(actor, { type: "ORDER", orderId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  const mode = body?.mode as ReorderMode | undefined;
  if (!mode || !VALID_MODES.includes(mode)) {
    return badRequest(`mode must be one of: ${VALID_MODES.join(", ")}`);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { rfq: { select: { specCard: true } } },
  });
  if (!order) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const newRfq = await prisma.rfq.create({
    data: {
      buyerId: actor.userId,
      status: "DRAFT",
      specCard: order.rfq.specCard as object,
    },
  });

  if (mode === "SAME_SUPPLIER") {
    await orchestratorService.openRfq(newRfq.id, [
      {
        supplierId: order.supplierId,
        rankReason: "Reordering -- same supplier as a previous order",
      },
    ]);
  }

  const result = await prisma.rfq.findUniqueOrThrow({ where: { id: newRfq.id } });
  return NextResponse.json(result, { status: 201 });
}

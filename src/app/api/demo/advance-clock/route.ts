import { NextResponse } from "next/server";
import { advanceClock, demoNow, isDemoModeEnabled } from "@/lib/demo-clock";
import { badRequest } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";
import { chaseAgent, orchestratorService, settlementService } from "@/lib/system";
import type { NormalisedSpecCard } from "@/lib/agents/spec-card";
import { notify } from "@/lib/services/notification/notify";

/**
 * POST /api/demo/advance-clock -- body { hours }. Per the BRD: "available
 * only when seed mode is enabled" (DEMO_MODE=true) -- unreachable (404,
 * same fail-closed shape as every other not-found path in this codebase)
 * in any environment that isn't explicitly a demo build, same requirement
 * as the SEEDER actor.
 *
 * Moves the virtual clock forward, then actually runs the two
 * time-dependent rules that a real deployment would run from a scheduled
 * job (see settlement-service.ts's own comment on why that -- not an
 * in-process timer -- is the real design; this route is this build's
 * stand-in for that job, driven by the demo clock instead of wall time):
 *
 * 1. ChaseAgent.run() against every pending invite -- CHASE actions just
 *    record the reminder; WIDEN actions mean an invite went unanswered
 *    long enough that OrchestratorService.widen() should bring in one more
 *    candidate supplier (the BRD's "supplier D" step), chosen the same way
 *    /match would (lowest MOQ among same-productType suppliers not already
 *    invited) since this route has no LLM call to spend on a single pick.
 * 2. SettlementService.autoReleaseIfDue() against every still-FUNDED hold.
 */
export async function POST(request: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.hours !== "number" || body.hours <= 0) {
    return badRequest("hours must be a positive number");
  }

  const now = advanceClock(body.hours);

  const chaseActions = await chaseAgent.run(now);
  const widened: { rfqId: string; supplierId: string }[] = [];

  for (const action of chaseActions) {
    if (action.type !== "WIDEN") continue;

    const rfq = await prisma.rfq.findUnique({ where: { id: action.rfqId } });
    if (!rfq) continue;
    const specCard = rfq.specCard as unknown as NormalisedSpecCard | null;
    if (!specCard?.productType) continue;

    const alreadyInvited = await prisma.rfqInvite.findMany({
      where: { rfqId: action.rfqId },
      select: { supplierId: true },
    });
    const excluded = new Set(alreadyInvited.map((i) => i.supplierId));

    const candidate = await prisma.supplierProfile.findFirst({
      where: {
        productTypes: { has: specCard.productType },
        userId: { notIn: [...excluded] },
      },
      orderBy: { minOrderQty: "asc" },
      select: { userId: true, businessName: true },
    });
    if (!candidate) continue;

    await orchestratorService.widen(action.rfqId, [
      {
        supplierId: candidate.userId,
        rankReason: "Added automatically after the original shortlist went unanswered past the chase window.",
      },
    ]);
    widened.push({ rfqId: action.rfqId, supplierId: candidate.userId });

    // rfq.shortlist_widened -- BRD's chase_8h row bundles this as a
    // buyer-facing side effect ("buyer also told the shortlist widened");
    // given its own templateKey here since the new supplier's rfq.invited
    // notification (sent inside OrchestratorService.widen -- the same
    // fanOut path /invite uses) already covers the supplier side.
    await notify({
      recipientUserId: rfq.buyerId,
      templateKey: "rfq.shortlist_widened",
      payload: { rfqId: action.rfqId, newSupplierId: candidate.userId },
      deepLink: `/buyer/rfqs/${action.rfqId}`,
    });
  }

  const fundedHolds = await prisma.hold.findMany({ where: { state: "FUNDED" } });
  const released: string[] = [];
  for (const hold of fundedHolds) {
    const updated = await settlementService.autoReleaseIfDue(hold.orderId, now);
    if (updated.state === "RELEASED") released.push(hold.orderId);
  }

  return NextResponse.json({ now: now.toISOString(), chaseActions, widened, released });
}

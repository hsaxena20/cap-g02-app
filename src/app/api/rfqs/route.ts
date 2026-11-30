import { NextResponse } from "next/server";
import { getCurrentActor } from "@/lib/api/current-actor";
import { unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** POST /api/rfqs -- create a blank DRAFT RFQ for the signed-in buyer. The spec card is filled in next via /draft. */
export async function POST() {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const rfq = await prisma.rfq.create({
    data: { buyerId: actor.userId, status: "DRAFT", specCard: {} },
  });
  return NextResponse.json(rfq, { status: 201 });
}

/** GET /api/rfqs -- the signed-in buyer's own RFQs. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "BUYER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const rfqs = await prisma.rfq.findMany({
    where: { buyerId: actor.userId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(rfqs);
}

import { NextResponse } from "next/server";
import { getCurrentActor } from "@/lib/api/current-actor";
import { unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/invites -- the signed-in supplier's own RfqInvites. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  if (actor.role !== "SUPPLIER") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const invites = await prisma.rfqInvite.findMany({
    where: { supplierId: actor.userId },
    orderBy: { invitedAt: "desc" },
    include: { rfq: { select: { specCard: true, status: true } } },
  });
  return NextResponse.json(invites);
}

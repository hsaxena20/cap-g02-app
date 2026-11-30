import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/rfqs/[rfqId] -- the RFQ itself. canAccess enforces who may read it: the owning buyer, or an invited supplier. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ rfqId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { rfqId } = await params;

  const access = await canAccess(actor, { type: "RFQ", rfqId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const rfq = await prisma.rfq.findUnique({ where: { id: rfqId } });
  if (!rfq) {
    // canAccess already said ALLOWED against the repo's own lookup, so this
    // would only happen on a delete race -- treat it the same way canAccess
    // would have: NOT_FOUND, never a 500.
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json(rfq);
}

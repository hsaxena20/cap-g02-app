import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/track-records/[partyId] -- the most recent computed TrackRecord for a party. Readable by any authenticated user (FR-B15/FR-S2: aggregate stats are shown to counterparties by design). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ partyId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { partyId } = await params;

  const access = await canAccess(actor, { type: "TRACK_RECORD", partyId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const trackRecord = await prisma.trackRecord.findFirst({
    where: { partyId },
    orderBy: { computedAt: "desc" },
  });
  if (!trackRecord) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json(trackRecord);
}

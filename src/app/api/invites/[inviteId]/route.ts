import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/invites/[inviteId] -- one invite. canAccess enforces the sealed-thread rule: the invited supplier, or the owning buyer -- never another supplier. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ inviteId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { inviteId } = await params;

  const access = await canAccess(
    actor,
    { type: "RFQ_INVITE", rfqInviteId: inviteId },
    "READ",
    prismaAccessRepo
  );
  if (!access.allowed) return accessDenied(access);

  const invite = await prisma.rfqInvite.findUnique({
    where: { id: inviteId },
    include: { rfq: true, quotes: { orderBy: { createdAt: "desc" } } },
  });
  if (!invite) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json(invite);
}

import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

const VALID_REASONS = ["OUT_OF_STOCK", "QTY_TOO_SMALL", "WRONG_GRADE", "CANNOT_MEET_DATE", "OTHER"];

/** POST /api/invites/[inviteId]/decline -- body { reason }, one of the BRD's fixed DeclineReason set (FR-S7). */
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
  if (!body || !VALID_REASONS.includes(body.reason)) {
    return badRequest(`reason must be one of: ${VALID_REASONS.join(", ")}`);
  }

  const invite = await prisma.rfqInvite.update({
    where: { id: inviteId },
    data: { status: "DECLINED", declineReason: body.reason, respondedAt: new Date() },
  });
  return NextResponse.json(invite);
}

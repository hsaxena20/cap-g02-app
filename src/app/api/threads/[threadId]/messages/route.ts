import { NextResponse } from "next/server";
import { canAccess } from "@/lib/auth/can-access";
import { prismaAccessRepo } from "@/lib/db/prisma-access-repo";
import { getCurrentActor } from "@/lib/api/current-actor";
import { accessDenied, badRequest, unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/threads/[threadId]/messages -- a sealed buyer<->supplier thread. canAccess's MESSAGE_THREAD check is what keeps one supplier's thread invisible to every other supplier. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { threadId } = await params;

  const access = await canAccess(actor, { type: "MESSAGE_THREAD", threadId }, "READ", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const messages = await prisma.message.findMany({
    where: { threadId },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(messages);
}

/** POST /api/threads/[threadId]/messages -- body { body }. A plain, human-typed TEXT message (not an agent draft -- those go through their own agent-specific routes so they get the AgentRun + approval bookkeeping those routes add). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();
  const { threadId } = await params;

  const access = await canAccess(actor, { type: "MESSAGE_THREAD", threadId }, "WRITE", prismaAccessRepo);
  if (!access.allowed) return accessDenied(access);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.body !== "string" || body.body.trim().length === 0) {
    return badRequest("body is required");
  }

  const message = await prisma.message.create({
    data: {
      threadId,
      senderRole: actor.role,
      senderId: actor.userId,
      kind: "TEXT",
      body: body.body,
    },
  });
  return NextResponse.json(message, { status: 201 });
}

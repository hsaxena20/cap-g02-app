import { NextResponse } from "next/server";
import { getCurrentActor } from "@/lib/api/current-actor";
import { unauthenticated } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** GET /api/auth/session -- who (if anyone) the current request is signed in as. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor || actor.kind !== "USER") return unauthenticated();

  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { id: true, role: true, name: true },
  });
  if (!user) return unauthenticated();

  return NextResponse.json(user);
}

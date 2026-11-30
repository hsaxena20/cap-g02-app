import { cookies } from "next/headers";
import type { Actor } from "@/lib/auth/types";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/session-token";
import { prisma } from "@/lib/db/client";

/**
 * Resolves the signed-in USER actor for the current request, or null if
 * there isn't one (no cookie, a tampered/expired token, or the user it
 * names no longer exists). Every API route calls this first; canAccess
 * never sees a request that skipped it.
 */
export async function getCurrentActor(): Promise<Actor | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const verified = verifySessionToken(token);
  if (!verified) return null;

  const user = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: { id: true, role: true },
  });
  if (!user) return null;

  return { kind: "USER", userId: user.id, role: user.role };
}

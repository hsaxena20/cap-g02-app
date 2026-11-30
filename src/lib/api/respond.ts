import { NextResponse } from "next/server";
import type { AccessResult } from "@/lib/auth/types";

/** 401: there is no signed-in actor at all (distinct from canAccess's 404/403, which assume an actor). */
export function unauthenticated() {
  return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
}

/** Maps a canAccess denial to the HTTP status the BRD's own keystone rule requires: NOT_FOUND -> 404, FORBIDDEN -> 403. */
export function accessDenied(result: Extract<AccessResult, { allowed: false }>) {
  const status = result.reason === "NOT_FOUND" ? 404 : 403;
  return NextResponse.json({ error: result.reason }, { status });
}

export function badRequest(message: string) {
  return NextResponse.json({ error: "BAD_REQUEST", message }, { status: 400 });
}

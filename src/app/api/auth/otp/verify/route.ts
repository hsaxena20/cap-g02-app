import { NextRequest, NextResponse } from "next/server";
import { verifyOtp } from "@/lib/auth/otp-store";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session-token";
import { badRequest } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** POST /api/auth/otp/verify -- phone+OTP auth, step 2. Sets the session cookie and returns the signed-in user. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.phone !== "string" || typeof body.code !== "string") {
    return badRequest("phone and code are required");
  }

  if (!verifyOtp(body.phone, body.code)) {
    return NextResponse.json({ error: "INVALID_OTP" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { phone: body.phone },
    select: { id: true, role: true, name: true },
  });
  if (!user) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const token = createSessionToken(user.id);
  const response = NextResponse.json({ id: user.id, role: user.role, name: user.name });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return response;
}

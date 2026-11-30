import { NextRequest, NextResponse } from "next/server";
import { consoleInAppNotificationAdapter } from "@/lib/adapters/notification/console-in-app";
import { issueOtp } from "@/lib/auth/otp-store";
import { badRequest } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/**
 * POST /api/auth/otp/request -- phone+OTP auth, step 1. This build does
 * not self-register users (buyers/suppliers only exist via the seed
 * script, same as the BRD's demo scope), so an unknown phone is a 404 --
 * not a hint that would help someone enumerate valid phone numbers, but
 * also not pretending an OTP was sent when nothing was.
 *
 * The "SMS" is simulated: the code is dispatched through
 * NotificationAdapter's CONSOLE channel, so it's visible in the server log
 * for whoever is running this demo. It is never included in this response.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.phone !== "string") {
    return badRequest("phone is required");
  }

  const user = await prisma.user.findUnique({
    where: { phone: body.phone },
    select: { id: true, name: true },
  });
  if (!user) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const code = issueOtp(body.phone);
  await consoleInAppNotificationAdapter.dispatch({
    id: "otp",
    channel: "CONSOLE",
    recipientUserId: user.id,
    templateKey: "auth.otp",
    payload: { phone: body.phone },
    deepLink: "/",
  });
  // The CONSOLE adapter only logs templateKey/deepLink, not payload -- print
  // the code itself here, where whoever is running the demo can see it.
  // eslint-disable-next-line no-console
  console.log(`[auth] OTP for ${body.phone} (${user.name}): ${code}`);

  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { isDemoModeEnabled } from "@/lib/demo-clock";
import { prisma } from "@/lib/db/client";

/**
 * GET /api/demo/lookup-supplier?userId=... or ?businessName=... -- DEMO_MODE
 * -gated (404 otherwise, same fail-closed pattern as every other demo-only
 * route), returns a seeded supplier's phone for test tooling only.
 *
 * This exists purely so the Playwright demo-script test (e2e/) can open a
 * second browser context and sign in *as* a specific shortlisted or
 * widened supplier. The buyer-facing UI never exposes a supplier's phone
 * (by design -- a buyer has no backdoor into a supplier's account), and
 * the Playwright test process can't import the generated Prisma client
 * directly (it's ESM-only; Playwright's own config/test loader runs
 * CommonJS). This route is the test-support seam instead, not a shortcut
 * around that invariant: it returns nothing else about the supplier, and
 * it's unreachable outside DEMO_MODE.
 */
export async function GET(request: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");
  const businessName = searchParams.get("businessName");

  const supplier = userId
    ? await prisma.supplierProfile.findUnique({
        where: { userId },
        select: { businessName: true, user: { select: { phone: true } } },
      })
    : businessName
      ? await prisma.supplierProfile.findFirst({
          where: { businessName },
          select: { businessName: true, user: { select: { phone: true } } },
        })
      : null;

  if (!userId && !businessName) {
    return NextResponse.json({ error: "BAD_REQUEST", message: "userId or businessName is required" }, { status: 400 });
  }
  if (!supplier) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  return NextResponse.json({ phone: supplier.user.phone, businessName: supplier.businessName });
}

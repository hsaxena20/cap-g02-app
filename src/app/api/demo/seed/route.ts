import { NextResponse } from "next/server";
import { isDemoModeEnabled } from "@/lib/demo-clock";
import { main as runSeed } from "../../../../../prisma/seed";

/**
 * POST /api/demo/seed -- DEMO_MODE-only (404, same fail-closed shape as
 * every other src/app/api/demo/* route otherwise), runs the exact same
 * prisma/seed.ts main() the CLI's `npm run seed` runs. This exists so a
 * freshly deployed environment with no shell access (a managed host's
 * dashboard, say) can still be seeded: hit this once, then turn DEMO_MODE
 * back off.
 *
 * Destructive by design, same as the CLI script it calls -- it clears
 * existing data before reseeding. That's fine for a demo build's own
 * throwaway database; it is exactly why this stays behind the DEMO_MODE
 * gate rather than being reachable in any environment meant to hold real
 * data.
 */
export async function POST() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  await runSeed();

  return NextResponse.json({ ok: true });
}

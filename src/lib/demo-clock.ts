// The BRD's own words: "A demo clock is a build requirement, not a
// convenience... without it neither the 8-hour chase nor the 72-hour
// auto-release can be shown to anyone." Every time-dependent service in
// this codebase already takes an injectable `now` parameter instead of
// calling `new Date()` internally (ChaseAgent.run, SettlementService's
// autoReleaseIfDue) -- this module is the one place that accumulates a
// virtual offset and is the only thing POST /api/demo/advance-clock touches.
//
// Honest limitation, same shape as otp-store.ts's: this offset is
// per-process, in-memory state. A restart resets it to zero. That is fine
// for a demo/capstone build with one dev-server process; a real deployment
// would never expose this route at all (see isDemoModeEnabled below).

let offsetMs = 0;

/** The virtual "now" every demo-aware route and service call should use instead of `new Date()`. */
export function demoNow(): Date {
  return new Date(Date.now() + offsetMs);
}

/** Moves the virtual clock forward by this many hours. Negative/zero is rejected -- the clock only ever advances. */
export function advanceClock(hours: number): Date {
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error("demo-clock: hours must be a positive, finite number");
  }
  offsetMs += hours * 60 * 60 * 1000;
  return demoNow();
}

/** Test/seed-reset hook -- not used by any request path. */
export function resetClockForTests(): void {
  offsetMs = 0;
}

/**
 * Per the BRD: "available only when seed mode is enabled." Set
 * DEMO_MODE=true to turn this route on at all -- it must be unreachable in
 * any environment holding real accounts, same requirement as the SEEDER
 * actor in src/lib/auth/types.ts.
 */
export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE === "true";
}

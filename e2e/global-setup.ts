// Playwright global setup. Per the BRD: "A single `npm run seed` must
// produce a database the demo script runs against with no manual setup" --
// so this re-seeds (deterministic rng, see prisma/seed.ts) before every
// run, then boots the already-built app (npm run build has already run --
// see package.json's "test:e2e" script) against a dedicated port with
// DEMO_MODE=true, so /api/demo/advance-clock (otherwise a 404) is
// reachable for the clock-driven chase/widen/auto-release steps.
//
// Spawned detached so this process (globalSetup runs in its own Node
// process, separate from the one running the tests) can exit while the
// server keeps running for the whole suite; global-teardown.ts kills it
// by the pid written here.
import { execSync, spawn } from "node:child_process";
import { openSync } from "node:fs";
import path from "node:path";
import { SERVER_LOG_PATH, SERVER_PID_PATH, BASE_URL } from "./env";

const ROOT = path.join(__dirname, "..");

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server at ${url} did not become ready in time: ${lastErr}`);
}

export default async function globalSetup() {
  console.log("[e2e] re-seeding database (npm run seed)...");
  execSync("npm run seed", { cwd: ROOT, stdio: "inherit" });

  console.log("[e2e] starting app server for the demo-script test...");
  const port = new URL(BASE_URL).port || "3100";
  const out = openSync(SERVER_LOG_PATH, "w");
  const nextBin = path.join(ROOT, "node_modules", ".bin", "next");
  const child = spawn(nextBin, ["start", "-p", port], {
    cwd: ROOT,
    env: { ...process.env, DEMO_MODE: "true" },
    detached: true,
    stdio: ["ignore", out, out],
  });
  child.unref();
  require("node:fs").writeFileSync(SERVER_PID_PATH, String(child.pid));

  await waitForServer(BASE_URL, 60_000);
  console.log(`[e2e] server ready at ${BASE_URL} (pid ${child.pid})`);
}

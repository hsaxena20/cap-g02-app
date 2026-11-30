import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/env";

/**
 * The BRD names this test's own existence as "the definition of done":
 * "Implement [the demo script] as an automated end-to-end test; the build
 * is not complete until it passes headless." See e2e/demo-script.spec.ts
 * for the step-by-step mapping and the handful of places it knowingly
 * adapts the BRD's literal wording to this build's already-tested
 * behaviour (documented inline at each point, not silently).
 *
 * globalSetup re-seeds the database and boots a dedicated server instance
 * (see e2e/global-setup.ts) rather than using Playwright's own `webServer`
 * option, because the test needs that server's stdout captured to a file
 * it can read the OTP back out of (readOtpFromLog in e2e/helpers.ts) --
 * `webServer` pipes output to Playwright's own logger, not to a file the
 * test process can tail.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: require.resolve("./e2e/global-setup"),
  globalTeardown: require.resolve("./e2e/global-teardown"),
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});

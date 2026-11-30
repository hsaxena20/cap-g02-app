import path from "node:path";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "./src"),
    },
  },
  test: {
    environment: "node",
    // e2e/*.spec.ts are Playwright tests (npx playwright test), not
    // Vitest -- excluded here so Vitest's default *.spec.ts glob doesn't
    // also try to run them (they import @playwright/test's own `test`).
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});

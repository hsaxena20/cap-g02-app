// Shared constants for Playwright global setup/teardown and spec files.
// Deliberately has no Prisma import: the generated Prisma client
// (prisma/schema.prisma's `generator client { provider = "prisma-client" }`)
// is ESM-only, and Playwright's own config/test loader runs CommonJS, so
// importing it here breaks config loading entirely (see
// e2e/helpers.ts's comment on how supplier phone lookups work instead).
import path from "node:path";

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
export const SERVER_LOG_PATH = path.join(__dirname, ".server.log");
export const SERVER_PID_PATH = path.join(__dirname, ".server.pid");

export function phoneFor(index: number, prefix: string): string {
  return `+91${prefix}${String(index).padStart(5, "0")}`;
}

// index 0 of BUYER_BUSINESS_NAMES in prisma/seed.ts -- "Annapurna Agro
// Traders" -- phoneFor(0, "90001").
export const BUYER_PHONE = phoneFor(0, "90001");

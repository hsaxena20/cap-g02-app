import { readFileSync, existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { BASE_URL, SERVER_LOG_PATH } from "./env";

/**
 * The OTP is deliberately never returned in the /api/auth/otp/request
 * response (see that route's own comment) -- it's dispatched through
 * NotificationAdapter's CONSOLE channel, i.e. printed to the server log,
 * same as a human running the demo would read it off their terminal. This
 * polls that same log file (global-setup.ts redirects the server's
 * stdout/stderr there) for the most recent line for this phone number.
 */
export async function readOtpFromLog(phone: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  const needle = `[auth] OTP for ${phone}`;
  while (Date.now() < deadline) {
    if (existsSync(SERVER_LOG_PATH)) {
      const log = readFileSync(SERVER_LOG_PATH, "utf8");
      const lines = log.split("\n").filter((l) => l.includes(needle));
      if (lines.length > 0) {
        const last = lines[lines.length - 1];
        const match = last.match(/:\s*(\d{6})\s*$/);
        if (match) return match[1];
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for an OTP for ${phone} in the server log`);
}

/** Drives the phone+OTP login form end to end for one phone number. */
export async function loginAs(page: Page, phone: string): Promise<void> {
  await page.goto("/login");
  await page.getByTestId("phone-input").fill(phone);
  await page.getByTestId("request-otp-button").click();
  await page.getByTestId("otp-input").waitFor();
  const otp = await readOtpFromLog(phone);
  await page.getByTestId("otp-input").fill(otp);
  await page.getByTestId("verify-otp-button").click();
  // Lands on /buyer or /supplier once the session cookie is set.
  await page.waitForURL(/\/(buyer|supplier)(\/|$)/);
}

interface SupplierLookup {
  phone: string;
  businessName: string;
}

async function lookupSupplier(query: string): Promise<SupplierLookup> {
  const res = await fetch(`${BASE_URL}/api/demo/lookup-supplier?${query}`);
  if (!res.ok) {
    throw new Error(`/api/demo/lookup-supplier?${query} returned ${res.status}`);
  }
  return res.json();
}

/**
 * The buyer-facing UI only ever shows a supplier's business name and city
 * -- never their phone (by design: a buyer has no backdoor into a
 * supplier's account). To open a second browser context *as* a
 * shortlisted supplier, the test looks their phone up through the
 * DEMO_MODE-only /api/demo/lookup-supplier route (see that route's own
 * comment for why this is a test-support seam, not a Prisma import here --
 * the generated Prisma client is ESM-only and breaks Playwright's own
 * CommonJS config/test loader).
 */
export async function phoneForSupplierBusinessName(businessName: string): Promise<string> {
  const { phone } = await lookupSupplier(`businessName=${encodeURIComponent(businessName)}`);
  return phone;
}

/**
 * Supplier D (the BRD's step-8 "widened" candidate) is identified by
 * userId, not business name -- /api/demo/advance-clock's `widened` array
 * returns `{ rfqId, supplierId }` pairs, since widening is a backend
 * decision with no UI of its own (the demo clock is an operator lever,
 * per the BRD's own "available only when seed mode is enabled" framing,
 * not a buyer-facing feature). This is the one place the test needs a
 * phone looked up by id rather than by business name.
 */
export async function phoneAndNameForUserId(userId: string): Promise<SupplierLookup> {
  return lookupSupplier(`userId=${encodeURIComponent(userId)}`);
}

/**
 * Seeded supplier business names are "<Name> <index+1>" (prisma/seed.ts),
 * so plain substring matching is unsafe -- "Balaji Woven Sacks 1" is a
 * literal substring of "Balaji Woven Sacks 16". Locator.filter({ hasText
 * }) does substring matching for a plain string, so every lookup by
 * business name in the spec uses this word-bounded regex instead.
 */
export function exactBusinessName(businessName: string): RegExp {
  const escaped = businessName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`);
}

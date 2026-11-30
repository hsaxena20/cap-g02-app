import { createHmac, timingSafeEqual } from "node:crypto";

// A minimal signed session token: userId + expiry + HMAC signature, base64url
// encoded. No external auth library -- the BRD's own auth requirement is
// "phone+OTP session auth," nothing more, and this is the whole of what
// that needs: a tamper-evident token the server can verify without a
// lookup table. SESSION_SECRET must be set in the environment; there is no
// insecure fallback.

export const SESSION_COOKIE_NAME = "cap_g02_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value) {
    throw new Error(
      "session-token: SESSION_SECRET is not set. Set it in the environment before issuing or verifying sessions."
    );
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createSessionToken(userId: string): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  return Buffer.from(`${payload}.${sign(payload)}`).toString("base64url");
}

export function verifySessionToken(token: string): { userId: string } | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 3) return null;
    const [userId, expiresAtStr, sig] = parts;
    const expected = sign(`${userId}.${expiresAtStr}`);

    const sigBuf = Buffer.from(sig, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    if (Date.now() > Number(expiresAtStr)) return null;
    return { userId };
  } catch {
    return null;
  }
}

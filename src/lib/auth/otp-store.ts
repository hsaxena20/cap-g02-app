// In-memory OTP store. Honest limitation: this is per-process state -- it
// is lost on restart and does not work across more than one server
// instance. That is an acceptable trade-off for this capstone build (single
// dev/demo deployment); a real deployment would move this to Redis or a
// short-lived DB table with the same TTL semantics, keyed the same way.

interface OtpEntry {
  code: string;
  expiresAt: number;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const store = new Map<string, OtpEntry>();

export function issueOtp(phone: string): string {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  store.set(phone, { code, expiresAt: Date.now() + OTP_TTL_MS });
  return code;
}

export function verifyOtp(phone: string, code: string): boolean {
  const entry = store.get(phone);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    store.delete(phone);
    return false;
  }
  const ok = entry.code === code;
  if (ok) store.delete(phone); // one-time use
  return ok;
}

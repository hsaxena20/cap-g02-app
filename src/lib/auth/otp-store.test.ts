import { describe, expect, it } from "vitest";
import { issueOtp, verifyOtp } from "./otp-store";

describe("otp-store", () => {
  it("accepts the exact code just issued, once", () => {
    const code = issueOtp("+911234567890");
    expect(verifyOtp("+911234567890", code)).toBe(true);
    // one-time use: the same code does not verify twice
    expect(verifyOtp("+911234567890", code)).toBe(false);
  });

  it("rejects a wrong code", () => {
    issueOtp("+919999999999");
    expect(verifyOtp("+919999999999", "000000")).toBe(false);
  });

  it("rejects a code for a phone that never requested one", () => {
    expect(verifyOtp("+910000000000", "123456")).toBe(false);
  });
});

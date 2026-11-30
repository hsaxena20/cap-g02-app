import type { GstinCheckResult, VerificationAdapter } from "./types";

// 15 characters: 2-digit state code, 10-character PAN (5 letters, 4 digits,
// 1 letter), 1 alphanumeric entity code, the literal "Z", 1 alphanumeric
// checksum character. This checks shape only, per the BRD -- it does not
// validate the checksum algorithm or look the number up anywhere.
const GSTIN_FORMAT =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const formatOnlyVerificationAdapter: VerificationAdapter = {
  async verifyGstin(gstin: string): Promise<GstinCheckResult> {
    const normalised = gstin.trim().toUpperCase();

    if (normalised.length !== 15) {
      return {
        valid: false,
        reason: `GSTIN must be 15 characters, got ${normalised.length}`,
      };
    }
    if (!GSTIN_FORMAT.test(normalised)) {
      return {
        valid: false,
        reason:
          "GSTIN does not match the expected format (2-digit state code + 10-char PAN + entity code + Z + checksum)",
      };
    }
    return { valid: true };
  },
};

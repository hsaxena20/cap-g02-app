// VerificationAdapter -- per the BRD's adapter table: "VerificationAdapter:
// GSTIN format-validation only." This build never looks a GSTIN up against
// the GST Network or any external registry -- it only checks that the
// string is SHAPED like a GSTIN. A format-valid GSTIN is not confirmed to
// exist or belong to the business that entered it.

export interface GstinCheckResult {
  valid: boolean;
  /** Present when valid is false: what about the string failed the format check. */
  reason?: string;
}

export interface VerificationAdapter {
  verifyGstin(gstin: string): Promise<GstinCheckResult>;
}

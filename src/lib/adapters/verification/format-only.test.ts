import { describe, expect, it } from "vitest";
import { formatOnlyVerificationAdapter } from "./format-only";

describe("formatOnlyVerificationAdapter", () => {
  it("accepts a well-formed GSTIN", async () => {
    const result = await formatOnlyVerificationAdapter.verifyGstin(
      "27AAPFU0939F1ZV"
    );
    expect(result.valid).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it("is case-insensitive and trims whitespace", async () => {
    const result = await formatOnlyVerificationAdapter.verifyGstin(
      "  27aapfu0939f1zv  "
    );
    expect(result.valid).toBe(true);
  });

  it("rejects a GSTIN of the wrong length", async () => {
    const result = await formatOnlyVerificationAdapter.verifyGstin(
      "27AAPFU0939F1Z"
    );
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/15 characters/);
  });

  it("rejects a GSTIN missing the literal Z in position 14", async () => {
    const result = await formatOnlyVerificationAdapter.verifyGstin(
      "27AAPFU0939F1AV"
    );
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/format/);
  });

  it("rejects a GSTIN with a malformed PAN segment", async () => {
    const result = await formatOnlyVerificationAdapter.verifyGstin(
      "27AAPF10939F1ZV"
    );
    expect(result.valid).toBe(false);
  });
});

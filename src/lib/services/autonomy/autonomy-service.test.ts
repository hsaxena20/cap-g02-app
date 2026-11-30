import { describe, expect, it } from "vitest";
import { autonomyService } from "./autonomy-service";
import type { AutonomyDial } from "./types";

const FULL_DIAL: AutonomyDial = {
  acknowledge: true,
  shareCatalogue: true,
  confirmStock: true,
  followUp: true,
  resendQuote: true,
};

describe("autonomyService.canAutoSend", () => {
  it("allows an action only when its own dial flag is true", () => {
    expect(autonomyService.canAutoSend(FULL_DIAL, "acknowledge")).toBe(true);
    expect(
      autonomyService.canAutoSend({ ...FULL_DIAL, acknowledge: false }, "acknowledge")
    ).toBe(false);
  });

  it("defaults to false (require approval) when the dial is missing entirely", () => {
    expect(autonomyService.canAutoSend(null, "acknowledge")).toBe(false);
    expect(autonomyService.canAutoSend(undefined, "followUp")).toBe(false);
  });

  it("defaults to false for a flag the stored dial doesn't have (never fails open)", () => {
    expect(autonomyService.canAutoSend({}, "resendQuote")).toBe(false);
  });

  it("checks each dial key independently", () => {
    const mixed: AutonomyDial = {
      acknowledge: true,
      shareCatalogue: false,
      confirmStock: true,
      followUp: false,
      resendQuote: false,
    };
    expect(autonomyService.canAutoSend(mixed, "acknowledge")).toBe(true);
    expect(autonomyService.canAutoSend(mixed, "shareCatalogue")).toBe(false);
    expect(autonomyService.canAutoSend(mixed, "confirmStock")).toBe(true);
  });
});

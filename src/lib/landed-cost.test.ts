import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  computeLandedCostPaise,
  rankByLandedCost,
  annualCostOfCapital,
  DEFAULT_ANNUAL_COST_OF_CAPITAL,
  classifyAgainstAcceptedBand,
  aboveBandThreshold,
  DEFAULT_ABOVE_BAND_THRESHOLD,
} from "./landed-cost";

describe("annualCostOfCapital", () => {
  const original = process.env.LANDED_COST_ANNUAL_CAPITAL_RATE;
  afterEach(() => {
    if (original === undefined) delete process.env.LANDED_COST_ANNUAL_CAPITAL_RATE;
    else process.env.LANDED_COST_ANNUAL_CAPITAL_RATE = original;
  });

  it("defaults to 0.14 per the BRD's open-questions table", () => {
    delete process.env.LANDED_COST_ANNUAL_CAPITAL_RATE;
    expect(annualCostOfCapital()).toBe(DEFAULT_ANNUAL_COST_OF_CAPITAL);
    expect(DEFAULT_ANNUAL_COST_OF_CAPITAL).toBe(0.14);
  });

  it("reads an override from config without touching code", () => {
    process.env.LANDED_COST_ANNUAL_CAPITAL_RATE = "0.2";
    expect(annualCostOfCapital()).toBe(0.2);
  });

  it("ignores a malformed override and falls back to the default", () => {
    process.env.LANDED_COST_ANNUAL_CAPITAL_RATE = "not-a-number";
    expect(annualCostOfCapital()).toBe(DEFAULT_ANNUAL_COST_OF_CAPITAL);
  });
});

describe("computeLandedCostPaise", () => {
  beforeEach(() => {
    delete process.env.LANDED_COST_ANNUAL_CAPITAL_RATE; // exercise the 0.14 default throughout
  });

  it("matches a hand-computed example: rate + freight-per-unit + GST, no credit discount at advance terms", () => {
    // r=10000, freight lump 50000 over 100 units -> f=500, g=18%, d=0
    // L = 10000 + 500 + 10000*0.18 - 0 = 12300
    const result = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 50_000,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 0,
        gstBasisPoints: 1800,
      },
      100
    );
    expect(result).toBe(12_300);
  });

  it("zeroes the freight term when freightBasis is DELIVERED -- it is already priced into the rate", () => {
    const withLumpFreight = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 50_000,
        freightBasis: "DELIVERED",
        paymentTermsDays: 0,
        gstBasisPoints: 0,
      },
      100
    );
    expect(withLumpFreight).toBe(10_000); // r + 0 freight + 0 GST - 0 discount
  });

  it("zeroes the freight term for FOR_DESTINATION the same way as DELIVERED", () => {
    const result = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 999_999,
        freightBasis: "FOR_DESTINATION",
        paymentTermsDays: 0,
        gstBasisPoints: 0,
      },
      100
    );
    expect(result).toBe(10_000);
  });

  it("applies a credit-term discount that grows with payment-terms days", () => {
    const advance = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 0,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 0,
        gstBasisPoints: 0,
      },
      100
    );
    const thirtyDays = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 0,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 30,
        gstBasisPoints: 0,
      },
      100
    );
    const sixtyDays = computeLandedCostPaise(
      {
        ratePaise: 10_000,
        freightAmountPaise: 0,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 60,
        gstBasisPoints: 0,
      },
      100
    );
    expect(thirtyDays).toBeLessThan(advance);
    expect(sixtyDays).toBeLessThan(thirtyDays);
  });

  it("rejects a non-positive quantity rather than silently dividing by zero or a negative", () => {
    const quote = {
      ratePaise: 10_000,
      freightAmountPaise: 0,
      freightBasis: "EX_WORKS" as const,
      paymentTermsDays: 0,
      gstBasisPoints: 0,
    };
    expect(() => computeLandedCostPaise(quote, 0)).toThrow();
    expect(() => computeLandedCostPaise(quote, -5)).toThrow();
  });

  it("demo-script step 9: a modestly higher rate at 30-day terms beats a lower rate against advance", () => {
    // ₹110/kg, advance payment, no freight, 18% GST.
    const lowerRateAdvance = computeLandedCostPaise(
      {
        ratePaise: 11_000,
        freightAmountPaise: 0,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 0,
        gstBasisPoints: 1800,
      },
      500
    );
    // ₹111/kg (higher), 30-day terms, otherwise identical.
    const higherRateThirtyDays = computeLandedCostPaise(
      {
        ratePaise: 11_100,
        freightAmountPaise: 0,
        freightBasis: "EX_WORKS",
        paymentTermsDays: 30,
        gstBasisPoints: 1800,
      },
      500
    );
    expect(higherRateThirtyDays).toBeLessThan(lowerRateAdvance);
  });
});

describe("rankByLandedCost", () => {
  it("marks exactly the lowest-landed-cost row, even with a tie", () => {
    const ranked = rankByLandedCost([
      { id: "a", landedCostPaise: 12_000 },
      { id: "b", landedCostPaise: 10_000 },
      { id: "c", landedCostPaise: 10_000 },
    ]);
    expect(ranked.find((r) => r.id === "a")!.isLowestLandedCost).toBe(false);
    expect(ranked.find((r) => r.id === "b")!.isLowestLandedCost).toBe(true);
    expect(ranked.find((r) => r.id === "c")!.isLowestLandedCost).toBe(true);
  });

  it("returns an empty array unchanged", () => {
    expect(rankByLandedCost([])).toEqual([]);
  });
});

describe("aboveBandThreshold", () => {
  const original = process.env.LANDED_COST_ABOVE_BAND_THRESHOLD;
  afterEach(() => {
    if (original === undefined) delete process.env.LANDED_COST_ABOVE_BAND_THRESHOLD;
    else process.env.LANDED_COST_ABOVE_BAND_THRESHOLD = original;
  });

  it("defaults to 5% per the BRD's open-questions table", () => {
    delete process.env.LANDED_COST_ABOVE_BAND_THRESHOLD;
    expect(aboveBandThreshold()).toBe(DEFAULT_ABOVE_BAND_THRESHOLD);
    expect(DEFAULT_ABOVE_BAND_THRESHOLD).toBe(0.05);
  });

  it("reads an override from config", () => {
    process.env.LANDED_COST_ABOVE_BAND_THRESHOLD = "0.1";
    expect(aboveBandThreshold()).toBe(0.1);
  });
});

describe("classifyAgainstAcceptedBand (FR-S11)", () => {
  beforeEach(() => {
    delete process.env.LANDED_COST_ABOVE_BAND_THRESHOLD; // exercise the 5% default
  });

  it("classifies a landed cost at or below the accepted one as INSIDE", () => {
    expect(classifyAgainstAcceptedBand(10_000, 10_000)).toBe("INSIDE");
    expect(classifyAgainstAcceptedBand(9_000, 10_000)).toBe("INSIDE");
  });

  it("classifies up to and including 5% above as INSIDE", () => {
    expect(classifyAgainstAcceptedBand(10_500, 10_000)).toBe("INSIDE"); // exactly +5%
    expect(classifyAgainstAcceptedBand(10_499, 10_000)).toBe("INSIDE");
  });

  it("classifies more than 5% above as ABOVE", () => {
    expect(classifyAgainstAcceptedBand(10_501, 10_000)).toBe("ABOVE");
    expect(classifyAgainstAcceptedBand(13_000, 10_000)).toBe("ABOVE"); // +30%
  });

  it("respects a configured threshold", () => {
    process.env.LANDED_COST_ABOVE_BAND_THRESHOLD = "0.1"; // 10%
    expect(classifyAgainstAcceptedBand(10_800, 10_000)).toBe("INSIDE"); // +8%, under 10%
    expect(classifyAgainstAcceptedBand(11_200, 10_000)).toBe("ABOVE"); // +12%, over 10%
  });
});

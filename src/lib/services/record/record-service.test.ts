import { describe, expect, it } from "vitest";
import { computeTrackRecord, createRecordService } from "./record-service";
import type { RecordRepo, TrackRecordInputs } from "./types";

describe("computeTrackRecord", () => {
  it("computes rates only over orders where the fact is known, not over all orders", () => {
    const inputs: TrackRecordInputs = {
      partyId: "supplier-1",
      partyRole: "SUPPLIER",
      orders: [
        { orderId: "o1", onTime: true, specMatched: true, disputed: false },
        { orderId: "o2", onTime: false, specMatched: true, disputed: false },
        { orderId: "o3", onTime: null, specMatched: null, disputed: false }, // not yet delivered
        { orderId: "o4", onTime: true, specMatched: false, disputed: true },
      ],
      responseHours: [2, 4, 6, 100],
    };

    const result = computeTrackRecord(inputs);
    // onTime known on o1,o2,o4 -> 2/3 true
    expect(result.onTimeRate).toBeCloseTo(2 / 3);
    // specMatched known on o1,o2,o4 -> 2/3 true
    expect(result.specMatchRate).toBeCloseTo(2 / 3);
    expect(result.disputeRate).toBeCloseTo(1 / 4);
    expect(result.orderCount).toBe(4);
    expect(result.medianResponseHours).toBe(5); // median of [2,4,6,100]
  });

  it("returns zeros rather than NaN when there is no history yet", () => {
    const result = computeTrackRecord({
      partyId: "supplier-new",
      partyRole: "SUPPLIER",
      orders: [],
      responseHours: [],
    });
    expect(result).toEqual({
      onTimeRate: 0,
      specMatchRate: 0,
      medianResponseHours: 0,
      disputeRate: 0,
      orderCount: 0,
    });
  });
});

describe("createRecordService", () => {
  it("gathers inputs, computes, and persists exactly one TrackRecord write", async () => {
    const writes: unknown[] = [];
    const repo: RecordRepo = {
      async gatherInputs() {
        return {
          partyId: "supplier-1",
          partyRole: "SUPPLIER",
          orders: [{ orderId: "o1", onTime: true, specMatched: true, disputed: false }],
          responseHours: [3],
        };
      },
      async writeTrackRecord(partyId, partyRole, computation) {
        writes.push({ partyId, partyRole, computation });
        return { id: "tr-1" };
      },
    };

    const service = createRecordService(repo);
    const result = await service.recompute("supplier-1");

    expect(result.orderCount).toBe(1);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ partyId: "supplier-1", partyRole: "SUPPLIER" });
  });
});

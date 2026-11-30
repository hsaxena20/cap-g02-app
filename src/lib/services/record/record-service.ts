import type {
  RecordRepo,
  RecordService,
  TrackRecordComputation,
  TrackRecordInputs,
} from "./types";

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function rate(hits: number, total: number): number {
  return total === 0 ? 0 : hits / total;
}

/** Pure computation, kept separate from the repo call so it's directly unit-testable with fixtures. */
export function computeTrackRecord(inputs: TrackRecordInputs): TrackRecordComputation {
  const { orders, responseHours } = inputs;

  const onTimeKnown = orders.filter((o) => o.onTime !== null);
  const specKnown = orders.filter((o) => o.specMatched !== null);
  const disputed = orders.filter((o) => o.disputed).length;

  return {
    onTimeRate: rate(onTimeKnown.filter((o) => o.onTime).length, onTimeKnown.length),
    specMatchRate: rate(specKnown.filter((o) => o.specMatched).length, specKnown.length),
    medianResponseHours: median(responseHours),
    disputeRate: rate(disputed, orders.length),
    orderCount: orders.length,
  };
}

export function createRecordService(repo: RecordRepo): RecordService {
  return {
    async recompute(partyId) {
      const inputs = await repo.gatherInputs(partyId);
      const computation = computeTrackRecord(inputs);
      await repo.writeTrackRecord(partyId, inputs.partyRole, computation);
      return computation;
    },
  };
}

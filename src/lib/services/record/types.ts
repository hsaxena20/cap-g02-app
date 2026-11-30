// RecordService -- per the BRD's role table, the one writer of TrackRecord:
// "Never from reviews, stars or any self-reported figure" -- every number
// here is computed from this party's own Order/Quote/Message/Dispute
// history, never entered by a human. canAccess's own checkTrackRecord
// branch enforces the write side of that rule (a plain USER actor can never
// WRITE a TrackRecord; only an AGENT actor, i.e. this service, can).

export type Role = "BUYER" | "SUPPLIER";

export interface TrackRecordInputs {
  partyId: string;
  partyRole: Role;
  /** Each delivered order this party was a counterparty on, oldest first. */
  orders: {
    orderId: string;
    /** Whether the order's promised delivery date was met. Null = not yet known / not applicable. */
    onTime: boolean | null;
    /** Whether the delivered goods matched the RFQ's spec card. Null = not yet known. */
    specMatched: boolean | null;
    disputed: boolean;
  }[];
  /** Hours between invite/RFQ creation and this party's first substantive response, one per RFQ this party was invited to or raised. */
  responseHours: number[];
}

export interface TrackRecordComputation {
  onTimeRate: number;
  specMatchRate: number;
  medianResponseHours: number;
  disputeRate: number;
  orderCount: number;
}

export interface RecordRepo {
  /** Everything RecordService needs to compute one party's TrackRecord, gathered from Prisma. */
  gatherInputs(partyId: string): Promise<TrackRecordInputs>;
  writeTrackRecord(
    partyId: string,
    partyRole: Role,
    computation: TrackRecordComputation
  ): Promise<{ id: string }>;
}

export interface RecordService {
  /** Recomputes and persists a fresh TrackRecord row for one party. Called after each order closes or dispute resolves. */
  recompute(partyId: string): Promise<TrackRecordComputation>;
}

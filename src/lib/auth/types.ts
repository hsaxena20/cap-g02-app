// Types for canAccess. Kept deliberately narrow -- this is the one function
// every data-access path (including every agent tool call) must go through,
// per the BRD: "Implement this as one server-side function,
// canAccess(actor, resource, action), called on every data-access path
// including agent tool calls. Never rely on the client hiding anything."

export type Role = "BUYER" | "SUPPLIER";

/**
 * Who is asking.
 *
 * AGENT is its own kind, not folded into USER, because an agent run is
 * scoped to exactly one RFQ (the one it was invoked for) on behalf of one
 * side -- it must not inherit a blanket "I am this user" grant that would
 * let a buyer-side agent wander into a different RFQ the same buyer owns.
 *
 * SEEDER exists only for `npm run seed` and must never be constructible in
 * a request-handling path. There is no HTTP route that can produce a
 * SeederActor; if you find yourself tempted to add one, don't.
 */
export type Actor =
  | { kind: "USER"; userId: string; role: Role }
  | {
      kind: "AGENT";
      agentName: string;
      scopedRfqId: string;
      actingAsUserId: string;
      actingAsRole: Role;
    }
  | { kind: "SEEDER" };

export type Resource =
  | { type: "RFQ"; rfqId: string }
  // The buyer's own cross-supplier comparison view. Deliberately a distinct
  // resource type from RFQ, because it is the one place in the system where
  // more than one supplier's quote is readable in a single response --
  // that must never be reachable through the same check as a single RFQ read.
  | { type: "RFQ_COMPARISON"; rfqId: string }
  | { type: "RFQ_INVITE"; rfqInviteId: string }
  | { type: "QUOTE"; quoteId: string }
  | { type: "MESSAGE_THREAD"; threadId: string }
  | { type: "ORDER"; orderId: string }
  | { type: "HOLD"; orderId: string }
  | { type: "DISPUTE"; disputeId: string }
  | { type: "TRACK_RECORD"; partyId: string };

export type Action = "READ" | "WRITE";

export type AccessDenialReason =
  | "NOT_FOUND" // resource does not exist, or -- the important case --
  // the actor has no business knowing it exists. Map this to HTTP 404.
  | "FORBIDDEN"; // resource exists and the actor can see that it exists,
// but may not act on it this way. Map this to HTTP 403.

export type AccessResult =
  | { allowed: true }
  | { allowed: false; reason: AccessDenialReason };

/**
 * The minimal set of lookups canAccess needs, as an interface rather than a
 * direct Prisma import. This keeps the authorization logic unit-testable
 * without a database, and keeps Prisma an implementation detail of one
 * adapter (src/lib/db/prisma-access-repo.ts) rather than something the
 * authorization rules themselves depend on.
 */
export interface AccessRepo {
  getRfq(rfqId: string): Promise<{ id: string; buyerId: string } | null>;
  getRfqInvite(
    rfqInviteId: string
  ): Promise<{ id: string; rfqId: string; supplierId: string } | null>;
  /** The row that makes the sealed thread sealed: does this supplier have an
   * invite on this RFQ at all? Must be a single indexed lookup in the real
   * adapter -- see the unique index on (rfqId, supplierId) in schema.prisma. */
  getRfqInviteBySupplier(
    rfqId: string,
    supplierId: string
  ): Promise<{ id: string } | null>;
  getQuote(
    quoteId: string
  ): Promise<{ id: string; rfqInviteId: string } | null>;
  getThread(
    threadId: string
  ): Promise<{ threadId: string; rfqId: string; supplierId: string } | null>;
  getOrder(
    orderId: string
  ): Promise<{
    id: string;
    rfqId: string;
    buyerId: string;
    supplierId: string;
  } | null>;
  getDispute(
    disputeId: string
  ): Promise<{ id: string; orderId: string } | null>;
}

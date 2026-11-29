import type {
  AccessRepo,
  AccessResult,
  Action,
  Actor,
  Resource,
  Role,
} from "./types";

const ALLOWED: AccessResult = { allowed: true };
const NOT_FOUND: AccessResult = { allowed: false, reason: "NOT_FOUND" };
const FORBIDDEN: AccessResult = { allowed: false, reason: "FORBIDDEN" };

/**
 * The single server-side gate for every data-access path, including every
 * agent tool call, per the BRD:
 *
 *   "Implement this as one server-side function, canAccess(actor, resource,
 *   action), called on every data-access path including agent tool calls.
 *   Never rely on the client hiding anything."
 *
 * The rule that matters most, and the reason this file exists on its own
 * rather than folded into a generic permissions helper: a supplier's read of
 * any RFQ-scoped resource must resolve through an existing RfqInvite row for
 * that supplier, and must fail closed (NOT_FOUND, never FORBIDDEN) when no
 * such row exists -- a FORBIDDEN would itself leak that the RFQ exists. Every
 * branch below that touches a supplier actor is written to preserve that.
 *
 * This function makes no side effects and throws nothing on its own (a
 * repo lookup can reject; that's the caller's problem, not an access
 * decision). It only decides yes/no-and-why; callers map the "why" to an
 * HTTP status (NOT_FOUND -> 404, FORBIDDEN -> 403) and callers are expected
 * to actually return 404 instead of 403 for every resource type here -- see
 * the repo-level test file for the specific regression test this guards.
 */
export async function canAccess(
  actor: Actor,
  resource: Resource,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  // SEEDER is a build-time-only identity. It is never constructed by any
  // HTTP route -- there is no middleware, header, or token that produces
  // one. Its gate is "can this process even obtain a SeederActor", enforced
  // by keeping SEEDER construction inside scripts/seed.ts only, not here.
  if (actor.kind === "SEEDER") {
    return ALLOWED;
  }

  if (actor.kind === "AGENT") {
    const scopeMatches = await agentScopeMatches(actor.scopedRfqId, resource, repo);
    if (!scopeMatches) {
      // An agent reaching outside the one RFQ it was invoked for is not a
      // permissions edge case to explain away -- it is the bug the BRD's
      // invariants exist to catch. Fail closed, same as an unrelated user.
      return NOT_FOUND;
    }
    return canAccess(
      { kind: "USER", userId: actor.actingAsUserId, role: actor.actingAsRole },
      resource,
      action,
      repo
    );
  }

  // From here, actor.kind === "USER".
  switch (resource.type) {
    case "RFQ":
      return checkRfq(actor, resource.rfqId, action, repo);
    case "RFQ_COMPARISON":
      return checkRfqComparison(actor, resource.rfqId, action, repo);
    case "RFQ_INVITE":
      return checkRfqInvite(actor, resource.rfqInviteId, action, repo);
    case "QUOTE":
      return checkQuote(actor, resource.quoteId, action, repo);
    case "MESSAGE_THREAD":
      return checkThread(actor, resource.threadId, action, repo);
    case "ORDER":
    case "HOLD":
      return checkOrder(actor, resource.orderId, action, repo);
    case "DISPUTE":
      return checkDispute(actor, resource.disputeId, action, repo);
    case "TRACK_RECORD":
      return checkTrackRecord(actor, resource.partyId, action);
  }
}

// ---------------------------------------------------------------------------
// Per-resource checks
// ---------------------------------------------------------------------------

async function checkRfq(
  actor: { userId: string; role: Role },
  rfqId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const rfq = await repo.getRfq(rfqId);
  if (!rfq) return NOT_FOUND;

  if (actor.role === "BUYER") {
    if (rfq.buyerId !== actor.userId) return NOT_FOUND; // never reveal another buyer's RFQ
    return ALLOWED;
  }

  // SUPPLIER: the keystone check. A direct RFQ read must resolve through
  // this supplier's own invite row, exactly like every other RFQ-scoped
  // resource -- there is no special case for the parent RFQ itself.
  const invite = await repo.getRfqInviteBySupplier(rfqId, actor.userId);
  if (!invite) return NOT_FOUND;
  if (action === "WRITE") return FORBIDDEN; // a supplier never edits the RFQ itself
  return ALLOWED;
}

async function checkRfqComparison(
  actor: { userId: string; role: Role },
  rfqId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  // The comparison view is the one place more than one supplier's quote is
  // readable in a single response. It must never be reachable the way a
  // single RFQ or invite is -- buyer-owned, full stop, no supplier path at
  // all, not even a narrowed one.
  if (actor.role === "SUPPLIER") return NOT_FOUND;

  const rfq = await repo.getRfq(rfqId);
  if (!rfq) return NOT_FOUND;
  if (rfq.buyerId !== actor.userId) return NOT_FOUND;
  if (action === "WRITE") return FORBIDDEN; // derived view, nothing writes to it directly
  return ALLOWED;
}

async function checkRfqInvite(
  actor: { userId: string; role: Role },
  rfqInviteId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const invite = await repo.getRfqInvite(rfqInviteId);
  if (!invite) return NOT_FOUND;

  if (actor.role === "SUPPLIER") {
    if (invite.supplierId !== actor.userId) return NOT_FOUND; // never another supplier's invite
    return ALLOWED; // own invite: read, mark-viewed, decline, etc.
  }

  // BUYER
  const rfq = await repo.getRfq(invite.rfqId);
  if (!rfq || rfq.buyerId !== actor.userId) return NOT_FOUND;
  return ALLOWED;
}

async function checkQuote(
  actor: { userId: string; role: Role },
  quoteId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const quote = await repo.getQuote(quoteId);
  if (!quote) return NOT_FOUND;
  const invite = await repo.getRfqInvite(quote.rfqInviteId);
  if (!invite) return NOT_FOUND;

  if (actor.role === "SUPPLIER") {
    // "A supplier can never read another supplier's quote" -- this is the
    // line in the BRD that names the invariant directly. NOT_FOUND, not
    // FORBIDDEN: a competitor must not learn that a quote exists at all.
    if (invite.supplierId !== actor.userId) return NOT_FOUND;
    return ALLOWED;
  }

  const rfq = await repo.getRfq(invite.rfqId);
  if (!rfq || rfq.buyerId !== actor.userId) return NOT_FOUND;
  return ALLOWED;
}

async function checkThread(
  actor: { userId: string; role: Role },
  threadId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const thread = await repo.getThread(threadId);
  if (!thread) return NOT_FOUND;

  if (actor.role === "SUPPLIER") {
    if (thread.supplierId !== actor.userId) return NOT_FOUND;
    return ALLOWED;
  }

  const rfq = await repo.getRfq(thread.rfqId);
  if (!rfq || rfq.buyerId !== actor.userId) return NOT_FOUND;
  return ALLOWED;
}

async function checkOrder(
  actor: { userId: string; role: Role },
  orderId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const order = await repo.getOrder(orderId);
  if (!order) return NOT_FOUND;

  const isParty =
    (actor.role === "BUYER" && order.buyerId === actor.userId) ||
    (actor.role === "SUPPLIER" && order.supplierId === actor.userId);
  if (!isParty) return NOT_FOUND;
  return ALLOWED;
}

async function checkDispute(
  actor: { userId: string; role: Role },
  disputeId: string,
  action: Action,
  repo: AccessRepo
): Promise<AccessResult> {
  const dispute = await repo.getDispute(disputeId);
  if (!dispute) return NOT_FOUND;
  const order = await repo.getOrder(dispute.orderId);
  if (!order) return NOT_FOUND;

  const isParty =
    (actor.role === "BUYER" && order.buyerId === actor.userId) ||
    (actor.role === "SUPPLIER" && order.supplierId === actor.userId);
  if (!isParty) return NOT_FOUND;

  // FR-B13 specifies the buyer raising a dispute; the BRD names no
  // supplier-side "raise a dispute" requirement. Both parties can read an
  // existing dispute on their shared order; only the buyer can create one
  // through this path today. Revisit this one line if a supplier-raised
  // dispute flow is added later -- it is the only asymmetry in this function
  // that isn't already explicit in the BRD's own role table.
  if (action === "WRITE" && actor.role !== "BUYER") return FORBIDDEN;
  return ALLOWED;
}

function checkTrackRecord(
  actor: { userId: string; role: Role },
  partyId: string,
  action: Action
): AccessResult {
  // Track Records are aggregate, non-sensitive performance stats shown by
  // design wherever the party is named to the other side (FR-B15, FR-S2) --
  // this is the opposite of the quote/identity-sealing rules above. Any
  // authenticated user may read any party's Track Record.
  if (action === "READ") return ALLOWED;

  // Nothing writes a TrackRecord through this path, ever. It is computed
  // by RecordService from closed orders only -- "Never from reviews, stars
  // or any self-reported figure." RecordService runs as an AGENT actor
  // (agentName "RecordService"), which is scope-checked in
  // agentScopeMatches before it ever reaches here; a plain USER actor
  // attempting a WRITE is always wrong.
  return FORBIDDEN;
}

// ---------------------------------------------------------------------------
// Agent scoping
// ---------------------------------------------------------------------------

/**
 * Does this resource belong to the one RFQ the agent run was invoked for?
 * TrackRecord is the deliberate exception: RecordService's writes span
 * whichever order just closed, not a single RFQ, so it is scoped by agent
 * name instead of by RFQ id.
 */
async function agentScopeMatches(
  scopedRfqId: string,
  resource: Resource,
  repo: AccessRepo
): Promise<boolean> {
  switch (resource.type) {
    case "RFQ":
    case "RFQ_COMPARISON":
      return resource.rfqId === scopedRfqId;
    case "RFQ_INVITE": {
      const invite = await repo.getRfqInvite(resource.rfqInviteId);
      return invite?.rfqId === scopedRfqId;
    }
    case "QUOTE": {
      const quote = await repo.getQuote(resource.quoteId);
      if (!quote) return false;
      const invite = await repo.getRfqInvite(quote.rfqInviteId);
      return invite?.rfqId === scopedRfqId;
    }
    case "MESSAGE_THREAD": {
      const thread = await repo.getThread(resource.threadId);
      return thread?.rfqId === scopedRfqId;
    }
    case "ORDER":
    case "HOLD": {
      const order = await repo.getOrder(resource.orderId);
      return order?.rfqId === scopedRfqId;
    }
    case "DISPUTE": {
      const dispute = await repo.getDispute(resource.disputeId);
      if (!dispute) return false;
      const order = await repo.getOrder(dispute.orderId);
      return order?.rfqId === scopedRfqId;
    }
    case "TRACK_RECORD":
      // RecordService is not scoped to a single RFQ; allow the delegate
      // check in canAccess (which still requires agentName ===
      // "RecordService" at the call site) to decide read/write.
      return true;
  }
}

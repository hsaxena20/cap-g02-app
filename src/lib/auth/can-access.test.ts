import { describe, expect, it } from "vitest";
import { canAccess } from "./can-access";
import type { AccessRepo } from "./types";

// A tiny in-memory fixture standing in for the database, so this file tests
// the authorization *rules* without needing Postgres. Two suppliers are
// invited to the same RFQ specifically so the "never another supplier's
// quote/invite" rules have something real to fail against if they regress.
const RFQ_1 = { id: "rfq-1", buyerId: "buyer-1" };
const RFQ_2 = { id: "rfq-2", buyerId: "buyer-1" };
const INVITE_1 = { id: "invite-1", rfqId: "rfq-1", supplierId: "supplier-1", threadId: "thread-1" };
const INVITE_2 = { id: "invite-2", rfqId: "rfq-1", supplierId: "supplier-2", threadId: "thread-2" };
const QUOTE_1 = { id: "quote-1", rfqInviteId: "invite-1" };
const ORDER_1 = { id: "order-1", rfqId: "rfq-1", buyerId: "buyer-1", supplierId: "supplier-1" };
const DISPUTE_1 = { id: "dispute-1", orderId: "order-1" };

function fakeRepo(): AccessRepo {
  return {
    async getRfq(rfqId) {
      return [RFQ_1, RFQ_2].find((r) => r.id === rfqId) ?? null;
    },
    async getRfqInvite(rfqInviteId) {
      return [INVITE_1, INVITE_2].find((i) => i.id === rfqInviteId) ?? null;
    },
    async getRfqInviteBySupplier(rfqId, supplierId) {
      const invite = [INVITE_1, INVITE_2].find(
        (i) => i.rfqId === rfqId && i.supplierId === supplierId
      );
      return invite ? { id: invite.id } : null;
    },
    async getQuote(quoteId) {
      return quoteId === QUOTE_1.id ? QUOTE_1 : null;
    },
    async getThread(threadId) {
      const invite = [INVITE_1, INVITE_2].find((i) => i.threadId === threadId);
      return invite
        ? { threadId: invite.threadId, rfqId: invite.rfqId, supplierId: invite.supplierId }
        : null;
    },
    async getOrder(orderId) {
      return orderId === ORDER_1.id ? ORDER_1 : null;
    },
    async getDispute(disputeId) {
      return disputeId === DISPUTE_1.id ? DISPUTE_1 : null;
    },
  };
}

describe("canAccess", () => {
  const repo = fakeRepo();

  // This is the single most important test in this file. It is a direct
  // transcription of the BRD's own regression test:
  // "a supplier not on a shortlist receives a 404, never a 403, since a 403
  // would itself leak that the RFQ exists."
  it("returns NOT_FOUND, never FORBIDDEN, when a supplier has no invite on the RFQ", async () => {
    const result = await canAccess(
      { kind: "USER", userId: "supplier-uninvited", role: "SUPPLIER" },
      { type: "RFQ", rfqId: RFQ_1.id },
      "READ",
      repo
    );
    expect(result).toEqual({ allowed: false, reason: "NOT_FOUND" });
  });

  it("lets an invited supplier read the RFQ, but not write it", async () => {
    const actor = { kind: "USER" as const, userId: "supplier-1", role: "SUPPLIER" as const };
    await expect(
      canAccess(actor, { type: "RFQ", rfqId: RFQ_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: true });
    await expect(
      canAccess(actor, { type: "RFQ", rfqId: RFQ_1.id }, "WRITE", repo)
    ).resolves.toEqual({ allowed: false, reason: "FORBIDDEN" });
  });

  it("lets the owning buyer read their own RFQ", async () => {
    await expect(
      canAccess(
        { kind: "USER", userId: "buyer-1", role: "BUYER" },
        { type: "RFQ", rfqId: RFQ_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: true });
  });

  it("hides one buyer's RFQ from another buyer as NOT_FOUND", async () => {
    await expect(
      canAccess(
        { kind: "USER", userId: "buyer-2", role: "BUYER" },
        { type: "RFQ", rfqId: RFQ_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });
  });

  it("never lets a supplier read another supplier's invite", async () => {
    await expect(
      canAccess(
        { kind: "USER", userId: "supplier-1", role: "SUPPLIER" },
        { type: "RFQ_INVITE", rfqInviteId: INVITE_2.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });
  });

  it("never lets a supplier read another supplier's quote", async () => {
    // QUOTE_1 belongs to INVITE_1 (supplier-1). supplier-2 must not see it,
    // and must not be able to tell the difference between "doesn't exist"
    // and "exists but isn't yours" -- both are NOT_FOUND.
    await expect(
      canAccess(
        { kind: "USER", userId: "supplier-2", role: "SUPPLIER" },
        { type: "QUOTE", quoteId: QUOTE_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });

    await expect(
      canAccess(
        { kind: "USER", userId: "supplier-1", role: "SUPPLIER" },
        { type: "QUOTE", quoteId: QUOTE_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: true });
  });

  it("never lets a supplier reach the buyer's comparison view", async () => {
    await expect(
      canAccess(
        { kind: "USER", userId: "supplier-1", role: "SUPPLIER" },
        { type: "RFQ_COMPARISON", rfqId: RFQ_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });

    await expect(
      canAccess(
        { kind: "USER", userId: "buyer-1", role: "BUYER" },
        { type: "RFQ_COMPARISON", rfqId: RFQ_1.id },
        "READ",
        repo
      )
    ).resolves.toEqual({ allowed: true });
  });

  it("scopes an agent run to exactly the one RFQ it was invoked for", async () => {
    const agentOnRfq1 = {
      kind: "AGENT" as const,
      agentName: "QuoteComposerAgent",
      scopedRfqId: RFQ_1.id,
      actingAsUserId: "supplier-1",
      actingAsRole: "SUPPLIER" as const,
    };
    await expect(
      canAccess(agentOnRfq1, { type: "QUOTE", quoteId: QUOTE_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: true });

    const agentOnRfq2 = { ...agentOnRfq1, scopedRfqId: RFQ_2.id };
    await expect(
      canAccess(agentOnRfq2, { type: "QUOTE", quoteId: QUOTE_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });
  });

  it("an agent still can't exceed what its acting-as user could do", async () => {
    // Scoped correctly to rfq-1, but acting as supplier-2 -- must not reach
    // supplier-1's quote just because the RFQ scope matches.
    const agent = {
      kind: "AGENT" as const,
      agentName: "QuoteComposerAgent",
      scopedRfqId: RFQ_1.id,
      actingAsUserId: "supplier-2",
      actingAsRole: "SUPPLIER" as const,
    };
    await expect(
      canAccess(agent, { type: "QUOTE", quoteId: QUOTE_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: false, reason: "NOT_FOUND" });
  });

  it("lets either party on an order read a shared dispute, but only the buyer write one", async () => {
    const buyer = { kind: "USER" as const, userId: "buyer-1", role: "BUYER" as const };
    const supplier = { kind: "USER" as const, userId: "supplier-1", role: "SUPPLIER" as const };

    await expect(
      canAccess(buyer, { type: "DISPUTE", disputeId: DISPUTE_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: true });
    await expect(
      canAccess(supplier, { type: "DISPUTE", disputeId: DISPUTE_1.id }, "READ", repo)
    ).resolves.toEqual({ allowed: true });

    await expect(
      canAccess(buyer, { type: "DISPUTE", disputeId: DISPUTE_1.id }, "WRITE", repo)
    ).resolves.toEqual({ allowed: true });
    await expect(
      canAccess(supplier, { type: "DISPUTE", disputeId: DISPUTE_1.id }, "WRITE", repo)
    ).resolves.toEqual({ allowed: false, reason: "FORBIDDEN" });
  });

  it("track records are readable by anyone but never user-writable", async () => {
    const anyUser = { kind: "USER" as const, userId: "buyer-2", role: "BUYER" as const };
    await expect(
      canAccess(anyUser, { type: "TRACK_RECORD", partyId: "supplier-1" }, "READ", repo)
    ).resolves.toEqual({ allowed: true });
    await expect(
      canAccess(anyUser, { type: "TRACK_RECORD", partyId: "supplier-1" }, "WRITE", repo)
    ).resolves.toEqual({ allowed: false, reason: "FORBIDDEN" });
  });
});

import { describe, expect, it } from "vitest";
import { createChaseAgent } from "./chase-agent";
import type { ChaseRepo, PendingInvite } from "./types";

const HOUR = 60 * 60 * 1000;

function fakeRepo(invites: PendingInvite[]) {
  const chases: { rfqInviteId: string; at: Date }[] = [];
  const noResponse: string[] = [];
  const chaseNotifications: string[] = [];
  const repo: ChaseRepo = {
    async getPendingInvites() {
      return invites;
    },
    async recordChase(rfqInviteId, at) {
      chases.push({ rfqInviteId, at });
    },
    async markNoResponse(rfqInviteId) {
      noResponse.push(rfqInviteId);
    },
    async notifyChase(rfqInviteId) {
      chaseNotifications.push(rfqInviteId);
    },
  };
  return { repo, chases, noResponse, chaseNotifications };
}

describe("ChaseAgent", () => {
  it("does nothing before the 8-hour chase window", async () => {
    const now = new Date("2026-01-02T00:00:00Z");
    const { repo, chases } = fakeRepo([
      {
        rfqInviteId: "inv-1",
        rfqId: "rfq-1",
        invitedAt: new Date(now.getTime() - 7 * HOUR),
        chasedAt: [],
      },
    ]);
    const agent = createChaseAgent({ repo });
    const actions = await agent.run(now);
    expect(actions).toEqual([]);
    expect(chases).toHaveLength(0);
  });

  it("chases an invite once it has gone unanswered for 8 hours", async () => {
    const now = new Date("2026-01-02T00:00:00Z");
    const { repo, chases, chaseNotifications } = fakeRepo([
      {
        rfqInviteId: "inv-1",
        rfqId: "rfq-1",
        invitedAt: new Date(now.getTime() - 8 * HOUR),
        chasedAt: [],
      },
    ]);
    const agent = createChaseAgent({ repo });
    const actions = await agent.run(now);
    expect(actions).toEqual([{ type: "CHASE", rfqInviteId: "inv-1" }]);
    expect(chases).toHaveLength(1);
    // rfq.chase -- BRD Notification outbox table, supplier-facing.
    expect(chaseNotifications).toEqual(["inv-1"]);
  });

  it("widens (and marks NO_RESPONSE) 8 hours after an unanswered chase", async () => {
    const now = new Date("2026-01-02T00:00:00Z");
    const { repo, noResponse, chaseNotifications } = fakeRepo([
      {
        rfqInviteId: "inv-1",
        rfqId: "rfq-1",
        invitedAt: new Date(now.getTime() - 20 * HOUR),
        chasedAt: [new Date(now.getTime() - 8 * HOUR)],
      },
    ]);
    const agent = createChaseAgent({ repo });
    const actions = await agent.run(now);
    expect(actions).toEqual([
      { type: "WIDEN", rfqId: "rfq-1", rfqInviteId: "inv-1" },
    ]);
    expect(noResponse).toEqual(["inv-1"]);
    // WIDEN doesn't re-send the chase notice -- it was already sent when
    // this invite was CHASEd earlier.
    expect(chaseNotifications).toHaveLength(0);
  });

  it("does not re-chase an invite that was already chased but isn't due to widen yet", async () => {
    const now = new Date("2026-01-02T00:00:00Z");
    const { repo, chases, noResponse } = fakeRepo([
      {
        rfqInviteId: "inv-1",
        rfqId: "rfq-1",
        invitedAt: new Date(now.getTime() - 10 * HOUR),
        chasedAt: [new Date(now.getTime() - 2 * HOUR)],
      },
    ]);
    const agent = createChaseAgent({ repo });
    const actions = await agent.run(now);
    expect(actions).toEqual([]);
    expect(chases).toHaveLength(0);
    expect(noResponse).toHaveLength(0);
  });
});

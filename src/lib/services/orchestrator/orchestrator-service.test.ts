import { describe, expect, it } from "vitest";
import { createOrchestratorService } from "./orchestrator-service";
import type { OrchestratorRepo } from "./types";

function fakeRepo(initialStatus: string) {
  let status = initialStatus;
  const invites: { rfqInviteId: string; supplierId: string }[] = [];
  const notifications: { id: string; recipientUserId: string; state?: string }[] = [];
  let nextInviteId = 1;
  let nextNotificationId = 1;

  const repo: OrchestratorRepo = {
    async getRfq() {
      return { id: "rfq-1", status };
    },
    async createInvites(_rfqId, candidates) {
      const created = candidates
        .filter((c) => !invites.some((i) => i.supplierId === c.supplierId))
        .map((c) => ({ rfqInviteId: `invite-${nextInviteId++}`, supplierId: c.supplierId }));
      invites.push(...created);
      return created;
    },
    async setRfqStatus(_rfqId, newStatus) {
      status = newStatus;
    },
    async createInviteNotification(supplierId) {
      const notification = {
        id: `notif-${nextNotificationId++}`,
        channel: "IN_APP" as const,
        recipientUserId: supplierId,
        templateKey: "rfq.invited",
        payload: {},
        deepLink: "/rfqs/rfq-1",
      };
      notifications.push(notification);
      return notification;
    },
    async markNotificationState(notificationId, state) {
      const n = notifications.find((x) => x.id === notificationId);
      if (n) n.state = state;
    },
  };

  return { repo, invites, notifications, getStatus: () => status };
}

const fakeNotifier = { async dispatch() { return { state: "SENT" as const }; } };

describe("OrchestratorService", () => {
  it("openRfq creates invites, notifies each supplier, and moves DRAFT -> OPEN", async () => {
    const { repo, invites, notifications, getStatus } = fakeRepo("DRAFT");
    const service = createOrchestratorService({ repo, notifier: fakeNotifier });

    const result = await service.openRfq("rfq-1", [
      { supplierId: "s1", rankReason: "best price history" },
      { supplierId: "s2", rankReason: "fastest response time" },
    ]);

    expect(result.invitedSupplierIds).toEqual(["s1", "s2"]);
    expect(invites).toHaveLength(2);
    expect(notifications.every((n) => n.state === "SENT")).toBe(true);
    expect(getStatus()).toBe("OPEN");
  });

  it("rejects opening an RFQ that isn't DRAFT", async () => {
    const { repo } = fakeRepo("OPEN");
    const service = createOrchestratorService({ repo, notifier: fakeNotifier });
    await expect(service.openRfq("rfq-1", [])).rejects.toThrow(/DRAFT/);
  });

  it("widen skips suppliers already invited", async () => {
    const { repo, invites } = fakeRepo("OPEN");
    const service = createOrchestratorService({ repo, notifier: fakeNotifier });

    await service.widen("rfq-1", [{ supplierId: "s1", rankReason: "widen round 1" }]);
    const result = await service.widen("rfq-1", [
      { supplierId: "s1", rankReason: "already invited, should be skipped" },
      { supplierId: "s2", rankReason: "new candidate" },
    ]);

    expect(result.invitedSupplierIds).toEqual(["s2"]);
    expect(invites.map((i) => i.supplierId)).toEqual(["s1", "s2"]);
  });

  it("rejects widening a DRAFT RFQ", async () => {
    const { repo } = fakeRepo("DRAFT");
    const service = createOrchestratorService({ repo, notifier: fakeNotifier });
    await expect(service.widen("rfq-1", [])).rejects.toThrow(/DRAFT/);
  });
});

import type { NotificationAdapter } from "@/lib/adapters/notification/types";
import type {
  InviteCandidate,
  OrchestratorRepo,
  OrchestratorService,
} from "./types";

async function fanOut(
  repo: OrchestratorRepo,
  notifier: NotificationAdapter,
  rfqId: string,
  candidates: InviteCandidate[]
): Promise<{ invitedSupplierIds: string[] }> {
  const created = await repo.createInvites(rfqId, candidates);

  for (const invite of created) {
    const notification = await repo.createInviteNotification(
      invite.supplierId,
      rfqId,
      invite.rfqInviteId
    );
    const result = await notifier.dispatch(notification);
    await repo.markNotificationState(notification.id, result.state);
  }

  return { invitedSupplierIds: created.map((c) => c.supplierId) };
}

export function createOrchestratorService(options: {
  repo: OrchestratorRepo;
  notifier: NotificationAdapter;
}): OrchestratorService {
  const { repo, notifier } = options;

  return {
    async openRfq(rfqId, candidates) {
      const rfq = await repo.getRfq(rfqId);
      if (!rfq) {
        throw new Error(`OrchestratorService: no RFQ ${rfqId}`);
      }
      if (rfq.status !== "DRAFT") {
        throw new Error(
          `OrchestratorService: cannot open RFQ ${rfqId} from status ${rfq.status} (must be DRAFT)`
        );
      }
      const result = await fanOut(repo, notifier, rfqId, candidates);
      await repo.setRfqStatus(rfqId, "OPEN");
      return result;
    },

    async widen(rfqId, candidates) {
      const rfq = await repo.getRfq(rfqId);
      if (!rfq) {
        throw new Error(`OrchestratorService: no RFQ ${rfqId}`);
      }
      if (rfq.status !== "OPEN" && rfq.status !== "NEGOTIATING") {
        throw new Error(
          `OrchestratorService: cannot widen RFQ ${rfqId} from status ${rfq.status}`
        );
      }
      return fanOut(repo, notifier, rfqId, candidates);
    },
  };
}

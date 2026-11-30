import type { ChaseAction, ChaseAgent, ChaseRepo, PendingInvite } from "./types";

const DEFAULT_CHASE_AFTER_MS = 8 * 60 * 60 * 1000; // 8 hours, per the BRD
const DEFAULT_WIDEN_AFTER_CHASE_MS = 8 * 60 * 60 * 1000; // a further 8 hours after the chase

function decide(
  invite: PendingInvite,
  now: Date,
  chaseAfterMs: number,
  widenAfterChaseMs: number
): ChaseAction | null {
  if (invite.chasedAt.length === 0) {
    const dueAt = invite.invitedAt.getTime() + chaseAfterMs;
    if (now.getTime() >= dueAt) {
      return { type: "CHASE", rfqInviteId: invite.rfqInviteId };
    }
    return null;
  }

  const lastChase = invite.chasedAt[invite.chasedAt.length - 1];
  const widenDueAt = lastChase.getTime() + widenAfterChaseMs;
  if (now.getTime() >= widenDueAt) {
    return {
      type: "WIDEN",
      rfqId: invite.rfqId,
      rfqInviteId: invite.rfqInviteId,
    };
  }
  return null;
}

/**
 * Deterministic -- no LLM call, so this does not go through AgentAdapter,
 * despite the BRD's own name for it. One pass: chase an invite once it's
 * gone unanswered for 8 hours, and if it's still unanswered 8 hours after
 * that chase, mark it NO_RESPONSE and signal the RFQ needs widening (inviting
 * more suppliers is OrchestratorService's job -- this agent only decides
 * it's time and reports which RFQ needs it).
 */
export function createChaseAgent(options: {
  repo: ChaseRepo;
  chaseAfterMs?: number;
  widenAfterChaseMs?: number;
}): ChaseAgent {
  const { repo } = options;
  const chaseAfterMs = options.chaseAfterMs ?? DEFAULT_CHASE_AFTER_MS;
  const widenAfterChaseMs = options.widenAfterChaseMs ?? DEFAULT_WIDEN_AFTER_CHASE_MS;

  return {
    async run(now = new Date()) {
      const pending = await repo.getPendingInvites(now);
      const actions: ChaseAction[] = [];

      for (const invite of pending) {
        const action = decide(invite, now, chaseAfterMs, widenAfterChaseMs);
        if (!action) continue;

        if (action.type === "CHASE") {
          await repo.recordChase(action.rfqInviteId, now);
          await repo.notifyChase(action.rfqInviteId);
        } else {
          await repo.markNoResponse(action.rfqInviteId);
        }
        actions.push(action);
      }

      return actions;
    },
  };
}

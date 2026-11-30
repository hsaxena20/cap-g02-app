import { prisma } from "@/lib/db/client";
import { consoleInAppNotificationAdapter } from "@/lib/adapters/notification/console-in-app";
import type {
  NotificationAdapter,
  NotificationChannel,
} from "@/lib/adapters/notification/types";

export interface NotifyParams {
  recipientUserId: string;
  /** e.g. "hold.funded", "quote.received" -- see the BRD's Notification outbox table. */
  templateKey: string;
  payload: unknown;
  deepLink: string;
  /** Defaults to IN_APP -- the channel every templateKey in this build actually uses. */
  channel?: NotificationChannel;
}

/**
 * Writes the Notification outbox row first (PENDING), then dispatches it
 * via NotificationAdapter and persists the resulting state -- the same
 * create -> dispatch -> mark sequence OrchestratorService already uses for
 * rfq.invited (see prisma-orchestrator-repo.ts's createInviteNotification +
 * markNotificationState), pulled out here as a shared helper so every other
 * templateKey in the BRD's table (quote.received, quote.not_selected,
 * order.placed, hold.funded, order.dispatched, hold.released,
 * dispute.raised, and this build's own rfq.chase / rfq.shortlist_widened)
 * doesn't re-implement the same three steps.
 *
 * Never throws on a dispatch failure -- a notification whose channel
 * couldn't send (e.g. WHATSAPP, which this build's adapter always fails;
 * see console-in-app.ts) is recorded as FAILED, not a reason to fail the
 * request that triggered it. The outbox row is the durable record either
 * way; retrying a FAILED send is the pilot's problem, not this demo's.
 */
export async function notify(
  params: NotifyParams,
  notifier: NotificationAdapter = consoleInAppNotificationAdapter
): Promise<void> {
  const row = await prisma.notification.create({
    data: {
      recipientUserId: params.recipientUserId,
      channel: params.channel ?? "IN_APP",
      templateKey: params.templateKey,
      payload: params.payload as object,
      deepLink: params.deepLink,
    },
  });
  const result = await notifier.dispatch({
    id: row.id,
    channel: row.channel,
    recipientUserId: row.recipientUserId,
    templateKey: row.templateKey,
    payload: row.payload,
    deepLink: row.deepLink,
  });
  await prisma.notification.update({
    where: { id: row.id },
    data: {
      state: result.state,
      sentAt: result.state === "SENT" ? new Date() : undefined,
    },
  });
}

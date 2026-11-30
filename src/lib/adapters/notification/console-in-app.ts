import type {
  NotificationAdapter,
  NotificationDispatchResult,
} from "./types";

/**
 * NotificationAdapter: this build.
 *
 * - IN_APP needs no real dispatch: the Notification row, already written by
 *   the caller before this adapter runs, IS the in-app bell -- the UI reads
 *   the outbox table directly. This branch exists only to report SENT back.
 * - CONSOLE is this build's stand-in for a channel with a real external
 *   send. It logs the template and deep link so a demo reviewer can see
 *   every notification that would have gone out, and reports SENT.
 * - WHATSAPP is in the interface for completeness (it's a real channel in
 *   the BRD's production column) but this build must never attempt it: the
 *   project's WhatsApp Business test account is presently locked (error
 *   131031 -- see docs/n8n-contract.md). Always reports FAILED with that
 *   explanation so the caller can surface it rather than silently drop it.
 */
export const consoleInAppNotificationAdapter: NotificationAdapter = {
  async dispatch(input): Promise<NotificationDispatchResult> {
    switch (input.channel) {
      case "WHATSAPP":
        return {
          state: "FAILED",
          error:
            "WhatsApp channel not wired in this build: the project's WhatsApp Business test account is locked (see docs/n8n-contract.md)",
        };
      case "IN_APP":
        return { state: "SENT" };
      case "CONSOLE":
        // eslint-disable-next-line no-console
        console.log(
          `[notify] user=${input.recipientUserId} template=${input.templateKey} link=${input.deepLink}`
        );
        return { state: "SENT" };
    }
  },
};

// NotificationAdapter -- per the BRD's adapter table: "NotificationAdapter:
// outbox table + console/in-app." The Notification row itself (see
// schema.prisma) is the outbox: app code writes it via Prisma FIRST, with
// state PENDING, and only then calls this adapter to dispatch it on its
// channel. This adapter never creates or updates the Notification row --
// it only reports back whether the channel-level send succeeded, so the
// caller can persist the resulting state (SENT / FAILED) and sentAt.

export type NotificationChannel = "IN_APP" | "CONSOLE" | "WHATSAPP";

export interface NotificationDispatchInput {
  id: string;
  channel: NotificationChannel;
  recipientUserId: string;
  /** e.g. "rfq.invited", "hold.funded" -- see docs/notification-templates.md */
  templateKey: string;
  payload: unknown;
  deepLink: string;
}

export interface NotificationDispatchResult {
  state: "SENT" | "FAILED";
  error?: string;
}

export interface NotificationAdapter {
  dispatch(
    input: NotificationDispatchInput
  ): Promise<NotificationDispatchResult>;
}

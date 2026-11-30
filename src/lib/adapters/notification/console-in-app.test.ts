import { describe, expect, it, vi } from "vitest";
import { consoleInAppNotificationAdapter } from "./console-in-app";

const baseInput = {
  id: "notif-1",
  recipientUserId: "user-1",
  templateKey: "rfq.invited",
  payload: { rfqId: "rfq-1" },
  deepLink: "/rfqs/rfq-1",
};

describe("consoleInAppNotificationAdapter", () => {
  it("reports IN_APP as sent without logging (the outbox row is the delivery)", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await consoleInAppNotificationAdapter.dispatch({
      ...baseInput,
      channel: "IN_APP",
    });
    expect(result).toEqual({ state: "SENT" });
    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("logs and reports CONSOLE as sent", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await consoleInAppNotificationAdapter.dispatch({
      ...baseInput,
      channel: "CONSOLE",
    });
    expect(result).toEqual({ state: "SENT" });
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0]).toContain("rfq.invited");
    logSpy.mockRestore();
  });

  it("always reports WHATSAPP as failed with an explanation", async () => {
    const result = await consoleInAppNotificationAdapter.dispatch({
      ...baseInput,
      channel: "WHATSAPP",
    });
    expect(result.state).toBe("FAILED");
    expect(result.error).toMatch(/WhatsApp/);
  });
});

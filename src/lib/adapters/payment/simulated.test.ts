import { describe, expect, it } from "vitest";
import { simulatedPaymentAdapter } from "./simulated";

describe("simulatedPaymentAdapter", () => {
  it("funds a hold and returns a provider-shaped reference", async () => {
    const result = await simulatedPaymentAdapter.fundHold({
      orderId: "order-1",
      amountPaise: 10_000_00,
    });
    expect(result.providerRef).toMatch(/^SIM-/);
    expect(result.amountPaise).toBe(10_000_00);
    expect(result.occurredAt).toBeInstanceOf(Date);
  });

  it("releases a hold and returns a provider-shaped reference", async () => {
    const result = await simulatedPaymentAdapter.releaseHold({
      orderId: "order-1",
      amountPaise: 10_000_00,
    });
    expect(result.providerRef).toMatch(/^SIM-/);
  });

  it("returns a distinct providerRef on every call", async () => {
    const a = await simulatedPaymentAdapter.fundHold({
      orderId: "order-1",
      amountPaise: 100,
    });
    const b = await simulatedPaymentAdapter.fundHold({
      orderId: "order-1",
      amountPaise: 100,
    });
    expect(a.providerRef).not.toBe(b.providerRef);
  });

  it("rejects a non-positive amount", async () => {
    await expect(
      simulatedPaymentAdapter.fundHold({ orderId: "order-1", amountPaise: 0 })
    ).rejects.toThrow(/positive/);
    await expect(
      simulatedPaymentAdapter.fundHold({ orderId: "order-1", amountPaise: -5 })
    ).rejects.toThrow(/positive/);
  });

  it("rejects a non-integer amount (no floating point in the money path)", async () => {
    await expect(
      simulatedPaymentAdapter.fundHold({
        orderId: "order-1",
        amountPaise: 10.5,
      })
    ).rejects.toThrow(/integer/);
  });
});

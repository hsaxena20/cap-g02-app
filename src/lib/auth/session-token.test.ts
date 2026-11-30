import { afterEach, describe, expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "./session-token";

describe("session-token", () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret-do-not-use-in-prod";

  afterEach(() => {
    process.env.SESSION_SECRET = originalSecret ?? "test-secret-do-not-use-in-prod";
  });

  it("round-trips a userId through a token", () => {
    const token = createSessionToken("user-1");
    const result = verifySessionToken(token);
    expect(result).toEqual({ userId: "user-1" });
  });

  it("rejects a tampered token", () => {
    const token = createSessionToken("user-1");
    const tampered = token.slice(0, -2) + "xx";
    expect(verifySessionToken(tampered)).toBeNull();
  });

  it("rejects a token signed with a different secret", () => {
    const token = createSessionToken("user-1");
    process.env.SESSION_SECRET = "a-completely-different-secret";
    expect(verifySessionToken(token)).toBeNull();
  });

  it("rejects garbage input without throwing", () => {
    expect(verifySessionToken("not-a-real-token")).toBeNull();
    expect(verifySessionToken("")).toBeNull();
  });
});

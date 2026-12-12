import { DisconnectReason } from "livekit-client";
import { describe, expect, it } from "vitest";

import {
  isLostConnection,
  nextRetryDelayMs,
  RECONNECT_WINDOW_MS,
  ReconnectWindowPolicy,
  retryDelaySince,
} from "./reconnect";

describe("nextRetryDelayMs", () => {
  it("retries straight away first, then backs off to at most 6 s", () => {
    expect(nextRetryDelayMs(0, 0)).toBe(0);
    expect(nextRetryDelayMs(1, 0)).toBe(300);
    for (let retry = 2; retry < 200; retry += 1) {
      const delay = nextRetryDelayMs(retry, 1000)!;
      expect(delay).toBeGreaterThanOrEqual(1200);
      expect(delay).toBeLessThan(6000);
    }
  });

  it("keeps retrying for the whole 10 minutes", () => {
    expect(RECONNECT_WINDOW_MS).toBe(600_000);
    expect(nextRetryDelayMs(150, 599_000)).not.toBeNull();
  });

  it("never waits past the window, and stops once it is over", () => {
    expect(nextRetryDelayMs(50, 599_900)).toBeLessThanOrEqual(100);
    expect(nextRetryDelayMs(50, 600_000)).toBeNull();
    expect(nextRetryDelayMs(0, 700_000)).toBeNull();
  });
});

describe("ReconnectWindowPolicy", () => {
  it("follows the window it was given", () => {
    const policy = new ReconnectWindowPolicy(1000);
    expect(policy.nextRetryDelayInMs({ retryCount: 0, elapsedMs: 0 })).toBe(0);
    expect(policy.nextRetryDelayInMs({ retryCount: 40, elapsedMs: 1000 })).toBeNull();
  });
});

describe("isLostConnection", () => {
  it("treats network and server failures as recoverable", () => {
    expect(isLostConnection(undefined)).toBe(true);
    expect(isLostConnection(DisconnectReason.SERVER_SHUTDOWN)).toBe(true);
    expect(isLostConnection(DisconnectReason.SIGNAL_CLOSE)).toBe(true);
    expect(isLostConnection(DisconnectReason.CONNECTION_TIMEOUT)).toBe(true);
    expect(isLostConnection(DisconnectReason.JOIN_FAILURE)).toBe(true);
  });

  it("does not bring back someone who left or was removed", () => {
    expect(isLostConnection(DisconnectReason.CLIENT_INITIATED)).toBe(false);
    expect(isLostConnection(DisconnectReason.PARTICIPANT_REMOVED)).toBe(false);
    expect(isLostConnection(DisconnectReason.ROOM_DELETED)).toBe(false);
    expect(isLostConnection(DisconnectReason.DUPLICATE_IDENTITY)).toBe(false);
  });
});

describe("retryDelaySince", () => {
  it("measures the window from when the drop began", () => {
    expect(retryDelaySince(0, 1_000, 1_000)).toBe(0);
    expect(retryDelaySince(3, 1_000, 1_000 + RECONNECT_WINDOW_MS)).toBeNull();
  });
});

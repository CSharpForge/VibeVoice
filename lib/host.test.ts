import { describe, expect, it } from "vitest";

import {
  HOST_HANDOVER_DELAY_MS,
  hostClaimDelay,
  longestPresent,
  mayClaimHost,
} from "./host";
import type { RoomState } from "./room-state";

const state = (host: string | null): RoomState => ({ locked: false, removed: [], host });

describe("host rules", () => {
  it("picks whoever has been in the room the longest, ties by identity", () => {
    expect(longestPresent([])).toBeNull();
    expect(
      longestPresent([
        { identity: "b", joinedAtSeconds: 20 },
        { identity: "a", joinedAtSeconds: 30 },
        { identity: "c", joinedAtSeconds: 10 },
      ]),
    ).toBe("c");
    expect(
      longestPresent([
        { identity: "b", joinedAtSeconds: 10 },
        { identity: "a", joinedAtSeconds: 10 },
      ]),
    ).toBe("a");
  });

  it("makes the first person in a new room host straight away", () => {
    const present = [{ identity: "me", joinedAtSeconds: 10 }];
    expect(mayClaimHost(state(null), present, "me")).toBe(true);
    expect(hostClaimDelay(state(null), present, "me")).toBe(0);
  });

  it("does nothing while the host is in the room", () => {
    const present = [
      { identity: "host", joinedAtSeconds: 20 },
      { identity: "me", joinedAtSeconds: 10 },
    ];
    expect(mayClaimHost(state("host"), present, "me")).toBe(false);
    expect(hostClaimDelay(state("host"), present, "me")).toBeNull();
    expect(hostClaimDelay(state("host"), present, "host")).toBeNull();
  });

  it("hands over to the longest present once the host left, after a grace period", () => {
    const present = [
      { identity: "me", joinedAtSeconds: 10 },
      { identity: "other", joinedAtSeconds: 20 },
    ];
    expect(hostClaimDelay(state("gone"), present, "me")).toBe(HOST_HANDOVER_DELAY_MS);
    expect(hostClaimDelay(state("gone"), present, "other")).toBeNull();
  });

  it("takes over at once when alone in a room whose host left", () => {
    expect(
      hostClaimDelay(state("gone"), [{ identity: "me", joinedAtSeconds: 10 }], "me"),
    ).toBe(0);
  });
});

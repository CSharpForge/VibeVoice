import { describe, expect, it } from "vitest";

import type { AppConfig } from "./config";
import { createLiveKitToken } from "./livekit";
import {
  identityFromPreviousToken,
  MAX_REMOVED,
  parseRoomState,
  serializeRoomState,
} from "./moderation";

const config: AppConfig = {
  appSecret: "secret",
  livekitUrl: "wss://lk.example",
  livekitApiUrl: "https://lk.example",
  livekitApiKey: "api-key",
  livekitApiSecret: "api-secret",
  roomTokenTtlSeconds: 60,
};

describe("room state", () => {
  it("reads missing or broken metadata as an open room with no host", () => {
    expect(parseRoomState(undefined)).toEqual({ locked: false, removed: [], host: null });
    expect(parseRoomState("not json")).toEqual({ locked: false, removed: [], host: null });
    expect(parseRoomState('{"locked":"yes","removed":[1,"a"],"host":7}')).toEqual({
      locked: false,
      removed: ["a"],
      host: null,
    });
    expect(parseRoomState(`{"host":"${"x".repeat(201)}"}`).host).toBeNull();
  });

  it("round-trips and keeps only the latest removed identities", () => {
    const removed = Array.from({ length: MAX_REMOVED + 5 }, (_, i) => `p${i}`);
    const state = parseRoomState(serializeRoomState({ locked: true, removed, host: "h" }));

    expect(state.locked).toBe(true);
    expect(state.host).toBe("h");
    expect(state.removed).toHaveLength(MAX_REMOVED);
    expect(state.removed.at(-1)).toBe(`p${MAX_REMOVED + 4}`);
  });
});

describe("identityFromPreviousToken", () => {
  function token(roomName: string, identity: string, apiSecret = "api-secret") {
    return createLiveKitToken({
      apiKey: "api-key",
      apiSecret,
      identity,
      name: "Ada",
      roomName,
      ttlSeconds: 60,
    });
  }

  it("returns the identity of this server's token for the same room", async () => {
    const previous = await token("room_a", "room_a_123");
    expect(await identityFromPreviousToken(config, "room_a", previous)).toBe(
      "room_a_123",
    );
  });

  it("refuses tokens for another room, from another secret, or malformed", async () => {
    expect(
      await identityFromPreviousToken(config, "room_b", await token("room_a", "room_a_1")),
    ).toBeNull();
    expect(
      await identityFromPreviousToken(
        config,
        "room_a",
        await token("room_a", "room_a_1", "other-secret"),
      ),
    ).toBeNull();
    // An identity that does not belong to the room it was issued for.
    expect(
      await identityFromPreviousToken(config, "room_a", await token("room_a", "x")),
    ).toBeNull();
    expect(await identityFromPreviousToken(config, "room_a", "garbage")).toBeNull();
    expect(await identityFromPreviousToken(config, "room_a", undefined)).toBeNull();
  });
});

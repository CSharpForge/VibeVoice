import { describe, expect, it } from "vitest";

import {
  createRoom,
  deriveHostKey,
  derivePrivateRoomName,
  isHostKey,
  isValidRoomId,
  isValidRoomKey,
  normalizeDisplayName,
} from "./rooms";

describe("room privacy helpers", () => {
  it("creates a room without storing state", () => {
    const room = createRoom("secret");

    expect(Object.keys(room).sort()).toEqual(["hostKey", "roomId", "roomKey"]);
    expect(isValidRoomId(room.roomId)).toBe(true);
    expect(isValidRoomKey(room.roomKey)).toBe(true);
    expect(createRoom("secret").roomKey).not.toBe(room.roomKey);
    expect(isHostKey("secret", room.roomId, room.roomKey, room.hostKey)).toBe(true);
  });

  it("accepts only the host key derived for this room and secret", () => {
    const hostKey = deriveHostKey("secret", "room-123", "key-123456789");

    expect(hostKey).toHaveLength(32);
    expect(hostKey).not.toContain("key-123456789");
    expect(isHostKey("secret", "room-123", "key-123456789", hostKey)).toBe(true);
    expect(isHostKey("other", "room-123", "key-123456789", hostKey)).toBe(false);
    expect(isHostKey("secret", "room-123", "different-key", hostKey)).toBe(false);
    expect(isHostKey("secret", "room-123", "key-123456789", "short")).toBe(false);
    expect(isHostKey("secret", "room-123", "key-123456789", undefined)).toBe(false);
    // The host key is not the room's LiveKit name.
    expect(hostKey).not.toBe(
      derivePrivateRoomName("secret", "room-123", "key-123456789").slice(5, 37),
    );
  });

  it("derives stable private room names without exposing the key", () => {
    const first = derivePrivateRoomName("secret", "room-123", "key-123456789");
    const second = derivePrivateRoomName("secret", "room-123", "key-123456789");
    const changed = derivePrivateRoomName("secret", "room-123", "different-key");

    expect(first).toBe(second);
    expect(first).not.toBe(changed);
    expect(first).not.toContain("room-123");
    expect(first).not.toContain("key-123456789");
  });

  it("validates room inputs and display names", () => {
    expect(isValidRoomId("abc_DEF-123")).toBe(true);
    expect(isValidRoomId("../bad")).toBe(false);
    expect(isValidRoomKey("abc_DEF-123456789")).toBe(true);
    expect(isValidRoomKey("too-short")).toBe(false);
    expect(normalizeDisplayName("  Ada   Lovelace  ")).toBe("Ada Lovelace");
    expect(normalizeDisplayName("")).toBeNull();
  });
});

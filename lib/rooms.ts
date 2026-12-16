import crypto from "node:crypto";

const ROOM_ID_BYTES = 9;
const ROOM_KEY_BYTES = 18;

export type CreatedRoom = {
  roomId: string;
  roomKey: string;
  // Proves its holder is the room's host (moderation). Derived, not stored.
  hostKey: string;
};

// The browser builds the room link from its own address bar, so the server
// never has to guess its public origin from (forgeable) request headers.
export function createRoom(appSecret: string): CreatedRoom {
  const roomId = toToken(ROOM_ID_BYTES);
  const roomKey = toToken(ROOM_KEY_BYTES);
  return { roomId, roomKey, hostKey: deriveHostKey(appSecret, roomId, roomKey) };
}

// The host key is an HMAC of the room's id and key under APP_SECRET, so the
// server can check one without remembering anything, and it cannot be worked
// out from the room link and key that guests get.
export function deriveHostKey(
  appSecret: string,
  roomId: string,
  roomKey: string,
): string {
  return crypto
    .createHmac("sha256", appSecret)
    .update(`host:${roomId}:${roomKey}`)
    .digest("base64url")
    .slice(0, 32);
}

export function isHostKey(
  appSecret: string,
  roomId: string,
  roomKey: string,
  hostKey: unknown,
): boolean {
  if (typeof hostKey !== "string" || !/^[a-zA-Z0-9_-]{32}$/.test(hostKey)) {
    return false;
  }
  const expected = Buffer.from(deriveHostKey(appSecret, roomId, roomKey));
  return crypto.timingSafeEqual(expected, Buffer.from(hostKey));
}

export function derivePrivateRoomName(
  appSecret: string,
  roomId: string,
  roomKey: string,
): string {
  const digest = crypto
    .createHmac("sha256", appSecret)
    .update(`${roomId}:${roomKey}`)
    .digest("base64url");

  return `room_${digest.slice(0, 48)}`;
}

export function isValidRoomId(roomId: unknown): roomId is string {
  return typeof roomId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(roomId);
}

export function isValidRoomKey(roomKey: unknown): roomKey is string {
  return typeof roomKey === "string" && /^[a-zA-Z0-9_-]{16,160}$/.test(roomKey);
}

export function normalizeDisplayName(displayName: unknown): string | null {
  if (typeof displayName !== "string") {
    return null;
  }
  const normalized = displayName.trim().replace(/\s+/g, " ");
  if (normalized.length < 1 || normalized.length > 42) {
    return null;
  }
  return normalized;
}

function toToken(bytes: number): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

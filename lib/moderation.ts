import { RoomServiceClient, TokenVerifier } from "livekit-server-sdk";

import type { AppConfig } from "./config";
import { parseRoomState, type RoomState } from "./room-state";

export { MAX_REMOVED, parseRoomState, serializeRoomState, type RoomState } from "./room-state";

export function createRoomService(config: AppConfig) {
  return new RoomServiceClient(
    config.livekitApiUrl,
    config.livekitApiKey,
    config.livekitApiSecret,
  );
}

// null when the room does not exist yet (nobody is in it).
export async function readRoomState(
  service: RoomServiceClient,
  roomName: string,
): Promise<RoomState | null> {
  const [room] = await service.listRooms([roomName]);
  return room ? parseRoomState(room.metadata) : null;
}

// A token this server issued earlier for this room, so someone dropped from
// the call can come back as the same person (same identity), also while the
// room is locked. Its age does not matter, only its signature and room: the
// lock lasts only as long as the room, and removed identities are refused.
const PREVIOUS_TOKEN_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export async function identityFromPreviousToken(
  config: AppConfig,
  roomName: string,
  token: unknown,
): Promise<string | null> {
  if (typeof token !== "string" || token.length > 4096) {
    return null;
  }
  try {
    const claims = await new TokenVerifier(
      config.livekitApiKey,
      config.livekitApiSecret,
    ).verify(token, PREVIOUS_TOKEN_MAX_AGE_SECONDS);
    const identity = claims.sub;
    return claims.video?.room === roomName &&
      typeof identity === "string" &&
      identity.startsWith(`${roomName}_`)
      ? identity
      : null;
  } catch {
    return null;
  }
}

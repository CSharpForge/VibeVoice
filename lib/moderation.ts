import { ParticipantInfo_State, RoomServiceClient, TokenVerifier } from "livekit-server-sdk";

import type { AppConfig } from "./config";
import type { PresentParticipant } from "./host";
import { parseRoomState, type RoomState } from "./room-state";

export {
  EMPTY_ROOM_STATE,
  MAX_REMOVED,
  parseRoomState,
  serializeRoomState,
  type RoomState,
} from "./room-state";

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
  const room = await readRoom(service, roomName);
  return room ? room.state : null;
}

// The room's state and how many people are in it; null when it does not exist.
export async function readRoom(
  service: RoomServiceClient,
  roomName: string,
): Promise<{ state: RoomState; numParticipants: number } | null> {
  const [room] = await service.listRooms([roomName]);
  return room
    ? { state: parseRoomState(room.metadata), numParticipants: room.numParticipants ?? 0 }
    : null;
}

// Everyone in the room right now (people still joining count too).
export async function listPresent(
  service: RoomServiceClient,
  roomName: string,
): Promise<PresentParticipant[]> {
  const participants = await service.listParticipants(roomName);
  return participants
    .filter((participant) => participant.state !== ParticipantInfo_State.DISCONNECTED)
    .map((participant) => ({
      identity: participant.identity,
      joinedAtSeconds: Number(participant.joinedAt),
    }));
}

// A token this server issued earlier for this room: who it was issued to.
// Lets someone dropped from the call come back as the same person (same
// identity), also while the room is locked, and proves who is asking for a
// host action. Its age does not matter, only its signature and room: the
// lock and the host last only as long as the room, and removed identities
// are refused.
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

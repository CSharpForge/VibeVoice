import { TrackSource } from "livekit-server-sdk";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import {
  createRoomService,
  readRoomState,
  serializeRoomState,
} from "@/lib/moderation";
import {
  derivePrivateRoomName,
  isHostKey,
  isValidRoomId,
  isValidRoomKey,
} from "@/lib/rooms";

// Host actions. The host proves itself with the host key; the app then uses
// LiveKit's server API, so no client ever gets admin rights in the room.
//   lock / unlock   stop or allow new people joining
//   remove          disconnect someone and keep that identity out
//   mute            mute someone's microphone (they can unmute again)
const ACTIONS = ["lock", "unlock", "remove", "mute"] as const;
type Action = (typeof ACTIONS)[number];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply(400, { error: "Invalid JSON body." });
  }
  const { roomId, roomKey, hostKey, action, identity } = body ?? {};
  if (
    !isValidRoomId(roomId) ||
    !isValidRoomKey(roomKey) ||
    !ACTIONS.includes(action as Action)
  ) {
    return reply(400, { error: "Invalid moderation request." });
  }

  try {
    const config = getAppConfig();
    if (!isHostKey(config.appSecret, roomId, roomKey, hostKey)) {
      return reply(403, { error: "Only the host can do that." });
    }
    const roomName = derivePrivateRoomName(config.appSecret, roomId, roomKey);
    const needsTarget = action === "remove" || action === "mute";
    if (
      needsTarget &&
      (typeof identity !== "string" ||
        identity.length > 200 ||
        !identity.startsWith(`${roomName}_`))
    ) {
      return reply(400, { error: "Invalid participant." });
    }

    const service = createRoomService(config);
    const state = await readRoomState(service, roomName);
    if (!state) {
      return reply(404, { error: "Nobody is in this room." });
    }

    if (action === "lock" || action === "unlock") {
      await service.updateRoomMetadata(
        roomName,
        serializeRoomState({ ...state, locked: action === "lock" }),
      );
    } else if (action === "remove") {
      const target = identity as string;
      // Recorded first, so they cannot slip back in between the two calls.
      if (!state.removed.includes(target)) {
        await service.updateRoomMetadata(
          roomName,
          serializeRoomState({ ...state, removed: [...state.removed, target] }),
        );
      }
      await service.removeParticipant(roomName, target).catch(() => undefined);
    } else {
      const participant = await service
        .getParticipant(roomName, identity as string)
        .catch(() => null);
      const mic = participant?.tracks.find(
        (track) => track.source === TrackSource.MICROPHONE && !track.muted,
      );
      if (mic) {
        await service.mutePublishedTrack(roomName, identity as string, mic.sid, true);
      }
    }
    return reply(200, { ok: true });
  } catch (error) {
    console.error("moderate failed:", error);
    return reply(500, { error: "That didn't work. Try again." });
  }
}

function reply(status: number, body: object) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

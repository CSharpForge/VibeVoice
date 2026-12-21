import { TrackSource } from "livekit-server-sdk";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import { mayClaimHost } from "@/lib/host";
import {
  createRoomService,
  identityFromPreviousToken,
  listPresent,
  readRoomState,
  serializeRoomState,
} from "@/lib/moderation";
import { derivePrivateRoomName, isValidRoomId, isValidRoomKey } from "@/lib/rooms";

// Host actions. The caller proves who they are with the LiveKit token this
// server gave them for the room; the room's metadata says who the host is
// (lib/host.ts). The app then uses LiveKit's server API, so no client ever
// gets admin rights in the room.
//   claim           become host: only when the host is not in the room, and
//                   only for whoever has been in it the longest
//   lock / unlock   stop or allow new people joining
//   remove          disconnect someone and keep that identity out
//   mute            mute someone's microphone (they can unmute again)
const ACTIONS = ["claim", "lock", "unlock", "remove", "mute"] as const;
type Action = (typeof ACTIONS)[number];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply(400, { error: "Invalid JSON body." });
  }
  const { roomId, roomKey, token, action, identity } = body ?? {};
  if (
    !isValidRoomId(roomId) ||
    !isValidRoomKey(roomKey) ||
    !ACTIONS.includes(action as Action)
  ) {
    return reply(400, { error: "Invalid moderation request." });
  }

  try {
    const config = getAppConfig();
    const roomName = derivePrivateRoomName(config.appSecret, roomId, roomKey);
    const caller = await identityFromPreviousToken(config, roomName, token);
    if (!caller) {
      return reply(403, { error: "Only the host can do that." });
    }
    const needsTarget = action === "remove" || action === "mute";
    if (
      needsTarget &&
      (typeof identity !== "string" ||
        identity.length > 200 ||
        !identity.startsWith(`${roomName}_`) ||
        identity === caller)
    ) {
      return reply(400, { error: "Invalid participant." });
    }

    const service = createRoomService(config);
    const state = await readRoomState(service, roomName);
    if (!state) {
      return reply(404, { error: "Nobody is in this room." });
    }

    if (action === "claim") {
      if (state.host === caller) {
        return reply(200, { ok: true });
      }
      if (state.removed.includes(caller)) {
        return reply(403, { error: "Only the host can do that." });
      }
      const present = await listPresent(service, roomName);
      if (!mayClaimHost(state, present, caller)) {
        return reply(409, { error: "Someone else is the host." });
      }
      await service.updateRoomMetadata(
        roomName,
        serializeRoomState({ ...state, host: caller }),
      );
      return reply(200, { ok: true });
    }

    if (state.host !== caller) {
      return reply(403, { error: "Only the host can do that." });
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

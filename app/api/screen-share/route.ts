import { TrackSource } from "livekit-server-sdk";
import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import { createRoomService, identityFromPreviousToken } from "@/lib/moderation";
import { derivePrivateRoomName, isValidRoomId, isValidRoomKey } from "@/lib/rooms";
import { decideScreenShare, runInRoomQueue } from "@/lib/screen-share";

const SHARE_SOURCES = new Set([TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]);

// One screen share per room. The page calls this right after it starts
// sharing, with its LiveKit token to show who it is. The server keeps the
// caller's share and stops everyone else's through LiveKit's server API
// (a server mute, which stops the media at the server; the other person's
// page then ends its capture). No client gets admin rights in the room.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply(400, { error: "Invalid JSON body." });
  }
  const { roomId, roomKey, token } = body ?? {};
  if (!isValidRoomId(roomId) || !isValidRoomKey(roomKey)) {
    return reply(400, { error: "Invalid screen share request." });
  }

  try {
    const config = getAppConfig();
    const roomName = derivePrivateRoomName(config.appSecret, roomId, roomKey);
    const identity = await identityFromPreviousToken(config, roomName, token);
    if (!identity) {
      return reply(403, { error: "Join the room first." });
    }

    const service = createRoomService(config);
    const stopped = await runInRoomQueue(roomName, async () => {
      const participants = await service.listParticipants(roomName);
      const decision = decideScreenShare(
        participants.map((participant) => ({
          identity: participant.identity,
          shareTrackSids: participant.tracks
            .filter((track) => SHARE_SOURCES.has(track.source) && !track.muted)
            .map((track) => track.sid),
        })),
        identity,
      );
      if (!decision.keep) {
        return null;
      }
      for (const { identity: other, trackSid } of decision.stop) {
        // One track that already went away must not keep the rest running.
        await service
          .mutePublishedTrack(roomName, other, trackSid, true)
          .catch((error: unknown) => console.error("screen-share: mute failed:", error));
      }
      return decision.stop.length;
    });

    if (stopped === null) {
      return reply(409, { error: "Your screen share isn't running." });
    }
    return reply(200, { ok: true, stopped });
  } catch (error) {
    console.error("screen-share failed:", error);
    return reply(500, { error: "That didn't work. Try again." });
  }
}

function reply(status: number, body: object) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

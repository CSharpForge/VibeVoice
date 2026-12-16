import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import { createLiveKitToken, createParticipantIdentity } from "@/lib/livekit";
import {
  createRoomService,
  identityFromPreviousToken,
  readRoomState,
  type RoomState,
} from "@/lib/moderation";
import {
  derivePrivateRoomName,
  isHostKey,
  isValidRoomId,
  isValidRoomKey,
  normalizeDisplayName,
} from "@/lib/rooms";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body.");
  }

  if (!isTokenBody(body)) {
    return badRequest("roomId, roomKey, and displayName are required.");
  }

  const displayName = normalizeDisplayName(body.displayName);
  if (
    !isValidRoomId(body.roomId) ||
    !isValidRoomKey(body.roomKey) ||
    !displayName
  ) {
    return badRequest("Invalid room or display name.");
  }

  try {
    const config = getAppConfig();
    const roomName = derivePrivateRoomName(
      config.appSecret,
      body.roomId,
      body.roomKey,
    );
    // Optional: the host key from the host's link, and the token of an
    // earlier join from this tab, to come back as the same person.
    const isHost = isHostKey(config.appSecret, body.roomId, body.roomKey, body.hostKey);
    const state = await readRoomStateOrUnlocked(config, roomName);
    const previous = await identityFromPreviousToken(
      config,
      roomName,
      body.previousToken,
    );
    const returning = previous && !state.removed.includes(previous) ? previous : null;
    if (state.locked && !isHost && !returning) {
      return NextResponse.json(
        { error: "This room is locked. Ask the host to unlock it." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    const identity = returning ?? createParticipantIdentity(roomName);
    const token = await createLiveKitToken({
      apiKey: config.livekitApiKey,
      apiSecret: config.livekitApiSecret,
      identity,
      name: displayName,
      roomName,
      ttlSeconds: config.roomTokenTtlSeconds,
      isHost,
    });

    return NextResponse.json(
      {
        token,
        url: config.livekitUrl,
        host: isHost,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    // Details stay in the server log; the client gets nothing internal.
    console.error("livekit-token failed:", error);
    return NextResponse.json(
      { error: "Unable to create room token." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

// If LiveKit's server API cannot be reached, joining still works (the room
// counts as unlocked) and the failure goes to the server log: a broken lock
// check must not take every room down with it.
async function readRoomStateOrUnlocked(
  config: ReturnType<typeof getAppConfig>,
  roomName: string,
): Promise<RoomState> {
  try {
    return (
      (await readRoomState(createRoomService(config), roomName)) ?? {
        locked: false,
        removed: [],
      }
    );
  } catch (error) {
    console.error("livekit-token: room state unavailable:", error);
    return { locked: false, removed: [] };
  }
}

function badRequest(error: string) {
  return NextResponse.json(
    { error },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );
}

function isTokenBody(
  body: unknown,
): body is {
  roomId: unknown;
  roomKey: unknown;
  displayName: unknown;
  hostKey?: unknown;
  previousToken?: unknown;
} {
  return (
    typeof body === "object" &&
    body !== null &&
    "roomId" in body &&
    "roomKey" in body &&
    "displayName" in body
  );
}

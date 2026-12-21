import { TrackSource } from "livekit-server-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLiveKitToken } from "@/lib/livekit";
import { derivePrivateRoomName } from "@/lib/rooms";

type FakeTrack = { sid: string; source: TrackSource; muted: boolean };

// LiveKit's server API: who is in the room and what they publish. A server
// mute changes the room the next listParticipants call sees.
const livekit = vi.hoisted(() => ({
  participants: [] as { identity: string; tracks: FakeTrack[] }[],
  listParticipants: vi.fn(),
  mutePublishedTrack: vi.fn(),
}));

vi.mock("livekit-server-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("livekit-server-sdk")>();
  return {
    ...actual,
    RoomServiceClient: class {
      listParticipants = livekit.listParticipants;
      mutePublishedTrack = livekit.mutePublishedTrack;
    },
  };
});

const { POST: claimScreen } = await import("./route");

const ROOM_ID = "room_12345";
const ROOM_KEY = "key_123456789012345";
const ROOM_NAME = derivePrivateRoomName("app-secret", ROOM_ID, ROOM_KEY);
const ADA = `${ROOM_NAME}_ada`;
const BOB = `${ROOM_NAME}_bob`;
const CY = `${ROOM_NAME}_cy`;

function tokenFor(identity: string, roomName = ROOM_NAME) {
  return createLiveKitToken({
    apiKey: "api-key",
    apiSecret: "api-secret",
    identity,
    name: "Someone",
    roomName,
    ttlSeconds: 60,
  });
}

async function claim(identity: string, extra: Record<string, unknown> = {}) {
  return claimScreen(
    new Request("http://localhost/api/screen-share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomId: ROOM_ID,
        roomKey: ROOM_KEY,
        token: await tokenFor(identity),
        ...extra,
      }),
    }),
  );
}

function sharing(identity: string, withSound = false): {
  identity: string;
  tracks: FakeTrack[];
} {
  return {
    identity,
    tracks: [
      { sid: `TR_${identity}_mic`, source: TrackSource.MICROPHONE, muted: false },
      { sid: `TR_${identity}_screen`, source: TrackSource.SCREEN_SHARE, muted: false },
      ...(withSound
        ? [
            {
              sid: `TR_${identity}_sound`,
              source: TrackSource.SCREEN_SHARE_AUDIO,
              muted: false,
            },
          ]
        : []),
    ],
  };
}

function listening(identity: string) {
  return {
    identity,
    tracks: [{ sid: `TR_${identity}_mic`, source: TrackSource.MICROPHONE, muted: false }],
  };
}

function liveShares() {
  return livekit.participants.flatMap((p) =>
    p.tracks
      .filter((t) => t.source !== TrackSource.MICROPHONE && !t.muted)
      .map((t) => t.sid),
  );
}

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "app-secret");
  vi.stubEnv("LIVEKIT_URL", "wss://lk.example");
  vi.stubEnv("LIVEKIT_API_KEY", "api-key");
  vi.stubEnv("LIVEKIT_API_SECRET", "api-secret");
  livekit.participants = [];
  livekit.listParticipants.mockImplementation(async (room: string) => {
    expect(room).toBe(ROOM_NAME);
    // A copy, as the real API returns a fresh answer each time.
    return structuredClone(livekit.participants);
  });
  livekit.mutePublishedTrack.mockImplementation(
    async (_room: string, identity: string, sid: string, muted: boolean) => {
      // Takes a moment, so two claims at once would overlap without the queue.
      await new Promise((resolve) => setTimeout(resolve, 5));
      const track = livekit.participants
        .find((p) => p.identity === identity)
        ?.tracks.find((t) => t.sid === sid);
      if (track) {
        track.muted = muted;
      }
      return track;
    },
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("POST /api/screen-share", () => {
  it("stops the earlier share, sound included, when someone else starts sharing", async () => {
    livekit.participants = [sharing(ADA, true), sharing(BOB), listening(CY)];

    const response = await claim(BOB);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, stopped: 2 });
    expect(livekit.mutePublishedTrack).toHaveBeenCalledWith(
      ROOM_NAME,
      ADA,
      `TR_${ADA}_screen`,
      true,
    );
    expect(livekit.mutePublishedTrack).toHaveBeenCalledWith(
      ROOM_NAME,
      ADA,
      `TR_${ADA}_sound`,
      true,
    );
    expect(liveShares()).toEqual([`TR_${BOB}_screen`]);
  });

  it("leaves one share running when two people start at the same moment", async () => {
    livekit.participants = [sharing(ADA), sharing(BOB)];

    const [first, second] = await Promise.all([claim(ADA), claim(BOB)]);

    expect(first.status).toBe(200);
    // Bob's share was already stopped for Ada's by the time his request ran.
    expect(second.status).toBe(409);
    expect(liveShares()).toEqual([`TR_${ADA}_screen`]);
  });

  it("does nothing for someone who is not sharing", async () => {
    livekit.participants = [sharing(ADA), listening(BOB)];

    const response = await claim(BOB);

    expect(response.status).toBe(409);
    expect(livekit.mutePublishedTrack).not.toHaveBeenCalled();
    expect(liveShares()).toEqual([`TR_${ADA}_screen`]);
  });

  it("refuses a missing, forged or other room's token", async () => {
    livekit.participants = [sharing(ADA)];

    for (const token of [
      undefined,
      "not-a-token",
      await createLiveKitToken({
        apiKey: "api-key",
        apiSecret: "wrong-secret",
        identity: BOB,
        name: "Bob",
        roomName: ROOM_NAME,
        ttlSeconds: 60,
      }),
      await tokenFor(`other_${BOB}`, "other-room"),
    ]) {
      const response = await claim(BOB, { token });
      expect(response.status).toBe(403);
    }
    expect(livekit.listParticipants).not.toHaveBeenCalled();
    expect(liveShares()).toEqual([`TR_${ADA}_screen`]);
  });

  it("rejects a bad room and keeps LiveKit's errors to the server log", async () => {
    expect((await claim(BOB, { roomId: "../x" })).status).toBe(400);

    livekit.listParticipants.mockRejectedValueOnce(new Error("livekit internal detail"));
    livekit.participants = [sharing(BOB)];
    const failed = await claim(BOB);
    expect(failed.status).toBe(500);
    expect(JSON.stringify(await failed.json())).not.toContain("internal detail");
  });

  it("still stops the other shares when one of them is already gone", async () => {
    livekit.participants = [sharing(ADA), sharing(CY), sharing(BOB)];
    livekit.mutePublishedTrack.mockRejectedValueOnce(new Error("track not found"));

    const response = await claim(BOB);

    expect(response.status).toBe(200);
    expect(livekit.mutePublishedTrack).toHaveBeenCalledTimes(2);
    expect(liveShares()).toEqual([`TR_${ADA}_screen`, `TR_${BOB}_screen`]);
  });
});

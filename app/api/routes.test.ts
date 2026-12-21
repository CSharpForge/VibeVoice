import { ParticipantInfo_State, TokenVerifier, TrackSource } from "livekit-server-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLiveKitToken } from "@/lib/livekit";
import { serializeRoomState } from "@/lib/moderation";
import { derivePrivateRoomName } from "@/lib/rooms";

// LiveKit's server API, as the routes see it.
const livekit = vi.hoisted(() => ({
  metadata: undefined as string | undefined,
  exists: true,
  // Who is in the room: identity and when they joined (seconds).
  participants: [] as { identity: string; joinedAt: bigint; state?: number }[],
  listRooms: vi.fn(),
  listParticipants: vi.fn(),
  updateRoomMetadata: vi.fn(),
  removeParticipant: vi.fn(),
  getParticipant: vi.fn(),
  mutePublishedTrack: vi.fn(),
}));

vi.mock("livekit-server-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("livekit-server-sdk")>();
  return {
    ...actual,
    RoomServiceClient: class {
      listRooms = livekit.listRooms;
      listParticipants = livekit.listParticipants;
      updateRoomMetadata = livekit.updateRoomMetadata;
      removeParticipant = livekit.removeParticipant;
      getParticipant = livekit.getParticipant;
      mutePublishedTrack = livekit.mutePublishedTrack;
    },
  };
});

const { POST: token } = await import("./livekit-token/route");
const { POST: moderate } = await import("./moderate/route");
const { POST: rooms } = await import("./rooms/route");
const { GET: stats } = await import("./stats/route");

const ROOM_ID = "room_12345";
const ROOM_KEY = "key_123456789012345";
const ROOM_NAME = derivePrivateRoomName("app-secret", ROOM_ID, ROOM_KEY);
const HOST = `${ROOM_NAME}_host`;
const GUEST = `${ROOM_NAME}_guest`;

function post(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function claimsOf(response: Response) {
  const { token: jwt } = (await response.json()) as { token: string };
  return new TokenVerifier("api-key", "api-secret").verify(jwt);
}

function previousToken(identity: string) {
  return createLiveKitToken({
    apiKey: "api-key",
    apiSecret: "api-secret",
    identity,
    name: "Ada",
    roomName: ROOM_NAME,
    ttlSeconds: 60,
  });
}

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "app-secret");
  vi.stubEnv("LIVEKIT_URL", "wss://lk.example");
  vi.stubEnv("LIVEKIT_API_KEY", "api-key");
  vi.stubEnv("LIVEKIT_API_SECRET", "api-secret");
  livekit.metadata = undefined;
  livekit.exists = true;
  livekit.participants = [];
  livekit.listRooms.mockImplementation(async () =>
    livekit.exists
      ? [
          {
            name: ROOM_NAME,
            metadata: livekit.metadata ?? "",
            numParticipants: livekit.participants.length,
          },
        ]
      : [],
  );
  livekit.listParticipants.mockImplementation(async () =>
    livekit.participants.map((participant) => ({
      state: ParticipantInfo_State.ACTIVE,
      ...participant,
    })),
  );
  livekit.updateRoomMetadata.mockImplementation(async (_room, metadata: string) => {
    livekit.metadata = metadata;
  });
  livekit.removeParticipant.mockResolvedValue(undefined);
  livekit.mutePublishedTrack.mockResolvedValue({});
  livekit.getParticipant.mockResolvedValue({
    tracks: [
      { sid: "TR_screen", source: TrackSource.SCREEN_SHARE, muted: false },
      { sid: "TR_mic", source: TrackSource.MICROPHONE, muted: false },
    ],
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("POST /api/rooms", () => {
  it("returns only the room's id and key, no host key", async () => {
    const created = (await (await rooms()).json()) as Record<string, string>;
    expect(Object.keys(created).sort()).toEqual(["roomId", "roomKey"]);
  });
});

describe("GET /api/stats", () => {
  it("counts open rooms and the people in them, and caches briefly", async () => {
    vi.useFakeTimers();
    try {
      livekit.listRooms.mockResolvedValueOnce([
        { name: ROOM_NAME, metadata: "", numParticipants: 2 },
        { name: "room_other", metadata: "", numParticipants: 1 },
        { name: "room_empty", metadata: "", numParticipants: 0 },
      ]);
      const first = await stats();
      expect(first.status).toBe(200);
      expect(first.headers.get("Cache-Control")).toBe("no-store");
      expect(await first.json()).toEqual({ rooms: 2, people: 3 });

      // Within 5 seconds the same answer is served without asking LiveKit.
      await stats();
      expect(livekit.listRooms).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(5_000);
      livekit.listRooms.mockRejectedValueOnce(new Error("LiveKit down"));
      const failed = await stats();
      expect(failed.status).toBe(503);
      expect(failed.headers.get("Cache-Control")).toBe("no-store");
      expect(JSON.stringify(await failed.json())).not.toMatch(/LiveKit down/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("POST /api/livekit-token", () => {
  const join = { roomId: ROOM_ID, roomKey: ROOM_KEY, displayName: "Ada" };

  it("gives nobody a host marker in the token or the response", async () => {
    const response = await token(post({ ...join, hostKey: "x".repeat(32) }));
    expect(response.status).toBe(200);
    expect((await response.clone().json()).host).toBeUndefined();
    expect((await claimsOf(response)).attributes?.host).toBeUndefined();
  });

  it("refuses newcomers to a locked room with people in it", async () => {
    livekit.metadata = serializeRoomState({ locked: true, removed: [], host: HOST });
    livekit.participants = [{ identity: HOST, joinedAt: BigInt(100) }];

    const guest = await token(post(join));
    expect(guest.status).toBe(403);
    expect((await guest.json()).error).toMatch(/locked/);
    expect(guest.headers.get("Cache-Control")).toBe("no-store");
  });

  it("lets the next person into a locked room that everyone has left", async () => {
    livekit.metadata = serializeRoomState({ locked: true, removed: [], host: HOST });
    livekit.participants = [];

    expect((await token(post(join))).status).toBe(200);
  });

  it("lets someone already in a locked room back in as the same person", async () => {
    livekit.metadata = serializeRoomState({ locked: true, removed: [], host: HOST });
    livekit.participants = [{ identity: GUEST, joinedAt: BigInt(100) }];

    const back = await token(post({ ...join, previousToken: await previousToken(HOST) }));
    expect(back.status).toBe(200);
    expect((await claimsOf(back)).sub).toBe(HOST);
  });

  it("gives a removed person a new identity, and nothing while locked", async () => {
    const identity = `${ROOM_NAME}_abc`;
    const previous = await previousToken(identity);
    livekit.participants = [{ identity: HOST, joinedAt: BigInt(100) }];

    livekit.metadata = serializeRoomState({ locked: false, removed: [identity], host: HOST });
    const open = await token(post({ ...join, previousToken: previous }));
    expect((await claimsOf(open)).sub).not.toBe(identity);

    livekit.metadata = serializeRoomState({ locked: true, removed: [identity], host: HOST });
    expect((await token(post({ ...join, previousToken: previous }))).status).toBe(403);
  });

  it("still issues tokens when LiveKit's server API is unreachable", async () => {
    livekit.listRooms.mockRejectedValue(new Error("ECONNREFUSED"));
    expect((await token(post(join))).status).toBe(200);
  });
});

describe("POST /api/moderate", () => {
  const room = { roomId: ROOM_ID, roomKey: ROOM_KEY };
  let hostToken: string;
  let guestToken: string;

  beforeEach(async () => {
    hostToken = await previousToken(HOST);
    guestToken = await previousToken(GUEST);
    livekit.metadata = serializeRoomState({ locked: false, removed: [], host: HOST });
    livekit.participants = [
      { identity: HOST, joinedAt: BigInt(100) },
      { identity: GUEST, joinedAt: BigInt(200) },
    ];
  });

  function asHost(body: object) {
    return moderate(post({ ...room, token: hostToken, ...body }));
  }

  it("refuses anyone who is not the room's host", async () => {
    const guest = await moderate(post({ ...room, token: guestToken, action: "lock" }));
    expect(guest.status).toBe(403);
    // An old host key, a token for another room, or none at all.
    const oldStyle = await moderate(post({ ...room, hostKey: "x".repeat(32), action: "lock" }));
    expect(oldStyle.status).toBe(403);
    const otherRoom = await createLiveKitToken({
      apiKey: "api-key",
      apiSecret: "api-secret",
      identity: "room_other_host",
      name: "Ada",
      roomName: "room_other",
      ttlSeconds: 60,
    });
    expect((await moderate(post({ ...room, token: otherRoom, action: "lock" }))).status).toBe(403);
    expect(livekit.updateRoomMetadata).not.toHaveBeenCalled();
  });

  it("rejects unknown actions, participants outside the room, and the host themselves", async () => {
    expect((await asHost({ action: "ban" })).status).toBe(400);
    expect((await asHost({ action: "remove", identity: "room_other_x" })).status).toBe(400);
    expect((await asHost({ action: "remove", identity: HOST })).status).toBe(400);
    expect(livekit.removeParticipant).not.toHaveBeenCalled();
  });

  it("locks and unlocks the room through its metadata, keeping the host", async () => {
    expect((await asHost({ action: "lock" })).status).toBe(200);
    expect(JSON.parse(livekit.metadata!)).toEqual({ locked: true, removed: [], host: HOST });
    await asHost({ action: "unlock" });
    expect(JSON.parse(livekit.metadata!).locked).toBe(false);
  });

  it("records a removed person before disconnecting them", async () => {
    const response = await asHost({ action: "remove", identity: GUEST });
    expect(response.status).toBe(200);
    expect(JSON.parse(livekit.metadata!).removed).toEqual([GUEST]);
    expect(livekit.removeParticipant).toHaveBeenCalledWith(ROOM_NAME, GUEST);
    expect(livekit.updateRoomMetadata.mock.invocationCallOrder[0]).toBeLessThan(
      livekit.removeParticipant.mock.invocationCallOrder[0],
    );
  });

  it("mutes only the microphone", async () => {
    await asHost({ action: "mute", identity: GUEST });
    expect(livekit.mutePublishedTrack).toHaveBeenCalledWith(ROOM_NAME, GUEST, "TR_mic", true);
  });

  it("says so when nobody is in the room", async () => {
    livekit.exists = false;
    expect((await asHost({ action: "lock" })).status).toBe(404);
  });

  describe("claim", () => {
    it("makes the first person in a new room its host", async () => {
      livekit.metadata = undefined;
      livekit.participants = [{ identity: GUEST, joinedAt: BigInt(200) }];

      const response = await moderate(post({ ...room, token: guestToken, action: "claim" }));
      expect(response.status).toBe(200);
      expect(JSON.parse(livekit.metadata!).host).toBe(GUEST);
    });

    it("refuses while the host is still in the room", async () => {
      const response = await moderate(post({ ...room, token: guestToken, action: "claim" }));
      expect(response.status).toBe(409);
      expect(livekit.updateRoomMetadata).not.toHaveBeenCalled();
    });

    it("hands over to whoever has been in the room longest once the host left", async () => {
      const later = `${ROOM_NAME}_later`;
      livekit.participants = [
        { identity: later, joinedAt: BigInt(300) },
        { identity: GUEST, joinedAt: BigInt(200) },
        // Still listed while leaving: does not count.
        { identity: HOST, joinedAt: BigInt(100), state: ParticipantInfo_State.DISCONNECTED },
      ];

      const notFirst = await moderate(
        post({ ...room, token: await previousToken(later), action: "claim" }),
      );
      expect(notFirst.status).toBe(409);

      const first = await moderate(post({ ...room, token: guestToken, action: "claim" }));
      expect(first.status).toBe(200);
      expect(JSON.parse(livekit.metadata!)).toEqual({ locked: false, removed: [], host: GUEST });
    });

    it("keeps the lock and removed list, and refuses removed people", async () => {
      const removed = `${ROOM_NAME}_removed`;
      livekit.metadata = serializeRoomState({ locked: true, removed: [removed], host: HOST });
      livekit.participants = [{ identity: removed, joinedAt: BigInt(50) }];
      const refused = await moderate(
        post({ ...room, token: await previousToken(removed), action: "claim" }),
      );
      expect(refused.status).toBe(403);

      livekit.participants = [{ identity: GUEST, joinedAt: BigInt(200) }];
      await moderate(post({ ...room, token: guestToken, action: "claim" }));
      expect(JSON.parse(livekit.metadata!)).toEqual({
        locked: true,
        removed: [removed],
        host: GUEST,
      });
    });

    it("lets the new host moderate and the old one no longer", async () => {
      livekit.participants = [{ identity: GUEST, joinedAt: BigInt(200) }];
      await moderate(post({ ...room, token: guestToken, action: "claim" }));

      expect((await asHost({ action: "lock" })).status).toBe(403);
      const lock = await moderate(post({ ...room, token: guestToken, action: "lock" }));
      expect(lock.status).toBe(200);
    });
  });
});

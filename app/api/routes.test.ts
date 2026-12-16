import { TokenVerifier, TrackSource } from "livekit-server-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLiveKitToken } from "@/lib/livekit";
import { serializeRoomState } from "@/lib/moderation";
import { deriveHostKey, derivePrivateRoomName } from "@/lib/rooms";

// LiveKit's server API, as the routes see it.
const livekit = vi.hoisted(() => ({
  metadata: undefined as string | undefined,
  exists: true,
  listRooms: vi.fn(),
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

const ROOM_ID = "room_12345";
const ROOM_KEY = "key_123456789012345";
const ROOM_NAME = derivePrivateRoomName("app-secret", ROOM_ID, ROOM_KEY);
const HOST_KEY = deriveHostKey("app-secret", ROOM_ID, ROOM_KEY);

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
  livekit.listRooms.mockImplementation(async () =>
    livekit.exists ? [{ name: ROOM_NAME, metadata: livekit.metadata ?? "" }] : [],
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
  it("returns a host key that the server accepts for that room", async () => {
    const created = (await (await rooms()).json()) as Record<string, string>;
    expect(Object.keys(created).sort()).toEqual(["hostKey", "roomId", "roomKey"]);
    expect(created.hostKey).toBe(
      deriveHostKey("app-secret", created.roomId, created.roomKey),
    );
  });
});

describe("POST /api/livekit-token", () => {
  const join = { roomId: ROOM_ID, roomKey: ROOM_KEY, displayName: "Ada" };

  it("marks only a valid host key's holder as host", async () => {
    const guest = await token(post(join));
    expect((await guest.clone().json()).host).toBe(false);
    expect((await claimsOf(guest)).attributes?.host).toBeUndefined();

    const host = await token(post({ ...join, hostKey: HOST_KEY }));
    expect((await host.clone().json()).host).toBe(true);
    expect((await claimsOf(host)).attributes?.host).toBe("1");

    const forged = await token(post({ ...join, hostKey: "x".repeat(32) }));
    expect((await forged.json()).host).toBe(false);
  });

  it("refuses newcomers to a locked room, but not the host", async () => {
    livekit.metadata = serializeRoomState({ locked: true, removed: [] });

    const guest = await token(post(join));
    expect(guest.status).toBe(403);
    expect((await guest.json()).error).toMatch(/locked/);
    expect(guest.headers.get("Cache-Control")).toBe("no-store");

    expect((await token(post({ ...join, hostKey: HOST_KEY }))).status).toBe(200);
  });

  it("lets someone already in a locked room back in as the same person", async () => {
    livekit.metadata = serializeRoomState({ locked: true, removed: [] });
    const identity = `${ROOM_NAME}_abc`;

    const back = await token(post({ ...join, previousToken: await previousToken(identity) }));
    expect(back.status).toBe(200);
    expect((await claimsOf(back)).sub).toBe(identity);
  });

  it("gives a removed person a new identity, and nothing while locked", async () => {
    const identity = `${ROOM_NAME}_abc`;
    const previous = await previousToken(identity);

    livekit.metadata = serializeRoomState({ locked: false, removed: [identity] });
    const open = await token(post({ ...join, previousToken: previous }));
    expect((await claimsOf(open)).sub).not.toBe(identity);

    livekit.metadata = serializeRoomState({ locked: true, removed: [identity] });
    expect((await token(post({ ...join, previousToken: previous }))).status).toBe(403);
  });

  it("still issues tokens when LiveKit's server API is unreachable", async () => {
    livekit.listRooms.mockRejectedValue(new Error("ECONNREFUSED"));
    expect((await token(post(join))).status).toBe(200);
  });
});

describe("POST /api/moderate", () => {
  const host = { roomId: ROOM_ID, roomKey: ROOM_KEY, hostKey: HOST_KEY };
  const target = `${ROOM_NAME}_guest`;

  it("refuses anyone without the host key", async () => {
    const response = await moderate(post({ ...host, hostKey: undefined, action: "lock" }));
    expect(response.status).toBe(403);
    expect(livekit.updateRoomMetadata).not.toHaveBeenCalled();
  });

  it("rejects unknown actions and participants outside the room", async () => {
    expect((await moderate(post({ ...host, action: "ban" }))).status).toBe(400);
    const outsider = await moderate(post({ ...host, action: "remove", identity: "room_other_x" }));
    expect(outsider.status).toBe(400);
    expect(livekit.removeParticipant).not.toHaveBeenCalled();
  });

  it("locks and unlocks the room through its metadata", async () => {
    expect((await moderate(post({ ...host, action: "lock" }))).status).toBe(200);
    expect(JSON.parse(livekit.metadata!)).toEqual({ locked: true, removed: [] });
    await moderate(post({ ...host, action: "unlock" }));
    expect(JSON.parse(livekit.metadata!).locked).toBe(false);
  });

  it("records a removed person before disconnecting them", async () => {
    const response = await moderate(post({ ...host, action: "remove", identity: target }));
    expect(response.status).toBe(200);
    expect(JSON.parse(livekit.metadata!).removed).toEqual([target]);
    expect(livekit.removeParticipant).toHaveBeenCalledWith(ROOM_NAME, target);
    expect(livekit.updateRoomMetadata.mock.invocationCallOrder[0]).toBeLessThan(
      livekit.removeParticipant.mock.invocationCallOrder[0],
    );
  });

  it("mutes only the microphone", async () => {
    await moderate(post({ ...host, action: "mute", identity: target }));
    expect(livekit.mutePublishedTrack).toHaveBeenCalledWith(
      ROOM_NAME,
      target,
      "TR_mic",
      true,
    );
  });

  it("says so when nobody is in the room", async () => {
    livekit.exists = false;
    expect((await moderate(post({ ...host, action: "lock" }))).status).toBe(404);
  });
});

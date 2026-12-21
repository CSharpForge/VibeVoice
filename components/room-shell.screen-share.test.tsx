// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

// One screen share at a time, as the room page sees it: the fake room lets a
// test fire LiveKit's events the way the server would send them.
const live = vi.hoisted(() => ({
  room: null as null | {
    handlers: Map<string, Handler>;
    localParticipant: Record<string, unknown>;
    remoteParticipants: Map<string, Record<string, unknown>>;
  },
  setScreenShareEnabled: vi.fn(),
}));

vi.mock("livekit-client", async () => {
  const actual = await vi.importActual<typeof import("livekit-client")>(
    "livekit-client",
  );

  class FakeRoom {
    static getLocalDevices = vi.fn().mockResolvedValue([]);

    handlers = new Map<string, Handler>();
    metadata: string | undefined = undefined;
    activeSpeakers: unknown[] = [];
    remoteParticipants = new Map<string, Record<string, unknown>>();
    localParticipant: Record<string, unknown> = {
      identity: "me",
      name: "Me",
      isScreenShareEnabled: false,
      isMicrophoneEnabled: false,
      attributes: {},
      setMicrophoneEnabled: vi.fn().mockRejectedValue(new Error("no mic")),
      setScreenShareEnabled: live.setScreenShareEnabled,
      publishData: vi.fn(),
      getTrackPublication: () => undefined,
    };

    on(event: string, handler: Handler) {
      this.handlers.set(event, handler);
      return this;
    }

    async connect() {
      live.room = this;
    }

    startAudio = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn().mockResolvedValue(undefined);
  }

  return { ...actual, Room: FakeRoom };
});

const { RoomEvent, Track } = await import("livekit-client");
const { RoomShell } = await import("./room-shell");

function videoTrack(label: string) {
  return {
    label,
    kind: Track.Kind.Video,
    // The stage reuses one <video>; the label shows which share it plays.
    attach: (element: HTMLVideoElement) => {
      element.dataset.share = label;
      return element;
    },
    detach: () => [],
  };
}

function fire(event: string, ...args: unknown[]) {
  act(() => {
    live.room!.handlers.get(event)?.(...args);
  });
}

function shownShare() {
  return document.querySelector("video[data-share]")?.getAttribute("data-share") ?? null;
}

const fetchMock = vi.fn();

async function join() {
  render(<RoomShell roomId="room_123456" />);
  await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
  await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
  await userEvent.click(screen.getByRole("button", { name: /join room/i }));
  await screen.findByRole("button", { name: /start screen share/i });
}

describe("one screen share at a time", () => {
  beforeEach(() => {
    Object.assign(navigator, {
      mediaDevices: { getDisplayMedia: vi.fn() },
    });
    Object.assign(Element.prototype, { setPointerCapture: vi.fn() });
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/livekit-token"
        ? { ok: true, json: async () => ({ token: "lk-token", url: "ws://livekit.test" }) }
        : { ok: true, status: 200, json: async () => ({ ok: true, stopped: 1 }) },
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    window.sessionStorage.clear();
    Object.assign(navigator, { mediaDevices: undefined });
    live.setScreenShareEnabled.mockReset();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("asks the server to stop other shares once our own share starts", async () => {
    await join();
    const ours = videoTrack("mine");
    live.setScreenShareEnabled.mockImplementation(async (on: boolean) => {
      if (on) {
        fire(RoomEvent.LocalTrackPublished, {
          source: Track.Source.ScreenShare,
          track: ours,
        });
      }
    });

    await userEvent.click(screen.getByRole("button", { name: /start screen share/i }));

    const call = fetchMock.mock.calls.find(([url]) => url === "/api/screen-share");
    expect(call).toBeDefined();
    expect(JSON.parse(call![1].body)).toEqual({
      roomId: "room_123456",
      roomKey: "key_123456789012345",
      token: "lk-token",
    });
    expect(shownShare()).toBe("mine");
  });

  it("stops our capture and says why when someone else takes over", async () => {
    await join();
    const ours = videoTrack("mine");
    const ourPublication = { source: Track.Source.ScreenShare, track: ours };
    live.setScreenShareEnabled.mockImplementation(async (on: boolean) => {
      fire(
        on ? RoomEvent.LocalTrackPublished : RoomEvent.LocalTrackUnpublished,
        ourPublication,
      );
    });
    await userEvent.click(screen.getByRole("button", { name: /start screen share/i }));
    expect(shownShare()).toBe("mine");

    // Ada starts sharing; the server mutes our share for hers.
    const ada = { identity: "ada", name: "Ada", isScreenShareEnabled: true };
    live.room!.remoteParticipants.set("ada", ada);
    fire(
      RoomEvent.TrackSubscribed,
      videoTrack("ada"),
      { source: Track.Source.ScreenShare },
      ada,
    );
    expect(shownShare()).toBe("ada");
    fire(RoomEvent.TrackMuted, ourPublication, live.room!.localParticipant);

    expect(
      await screen.findByText("Ada started sharing, so your screen share stopped."),
    ).toBeInTheDocument();
    expect(live.setScreenShareEnabled).toHaveBeenLastCalledWith(false);
    expect(
      screen.getByRole("button", { name: /start screen share/i }),
    ).toBeInTheDocument();
    expect(shownShare()).toBe("ada");
  });

  it("keeps showing the new share when the old one's stop arrives after it", async () => {
    await join();
    const ada = { identity: "ada", name: "Ada" };
    const cy = { identity: "cy", name: "Cy" };
    const adaShare = videoTrack("ada");
    const adaPublication = { source: Track.Source.ScreenShare, track: adaShare };
    fire(RoomEvent.TrackSubscribed, adaShare, adaPublication, ada);
    expect(shownShare()).toBe("ada");

    // Cy takes over: Cy's share arrives, then Ada's is muted and goes away.
    fire(RoomEvent.TrackSubscribed, videoTrack("cy"), { source: Track.Source.ScreenShare }, cy);
    fire(RoomEvent.TrackMuted, adaPublication, ada);
    fire(RoomEvent.TrackUnsubscribed, adaShare, adaPublication, ada);

    expect(shownShare()).toBe("cy");
    expect(screen.queryByText(/your screen share stopped/i)).not.toBeInTheDocument();
  });

  it("switches back to a share that is still live when the newest stops", async () => {
    await join();
    const ada = { identity: "ada", name: "Ada" };
    const cy = { identity: "cy", name: "Cy" };
    const cyShare = videoTrack("cy");
    fire(RoomEvent.TrackSubscribed, videoTrack("ada"), { source: Track.Source.ScreenShare }, ada);
    fire(RoomEvent.TrackSubscribed, cyShare, { source: Track.Source.ScreenShare }, cy);
    expect(shownShare()).toBe("cy");

    fire(RoomEvent.TrackUnsubscribed, cyShare, { source: Track.Source.ScreenShare }, cy);

    expect(shownShare()).toBe("ada");
  });
});

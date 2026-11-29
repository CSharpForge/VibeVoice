// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

const setMicrophoneEnabled = vi.hoisted(() => vi.fn());
// When set, someone is already screen sharing at the moment we connect.
const sharing = vi.hoisted(() => ({ active: false }));
// The live fake room and the stream's audio track, so a test can fire events.
const live = vi.hoisted(() => ({
  room: null as null | { handlers: Map<string, (...args: unknown[]) => void> },
  streamTrack: null as unknown,
}));

// Regression test for the "late joiner cannot hear people already in the room" bug:
// LiveKit fires TrackSubscribed for tracks that are already published *while*
// room.connect() is still pending, i.e. before the in-room view exists.
vi.mock("livekit-client", async () => {
  const actual = await vi.importActual<typeof import("livekit-client")>(
    "livekit-client",
  );

  class FakeRoom {
    handlers = new Map<string, Handler>();
    activeSpeakers: unknown[] = [];
    remoteParticipants = new Map();
    localParticipant = {
      identity: "me",
      name: "Me",
      isScreenShareEnabled: false,
      setMicrophoneEnabled,
      getTrackPublication: vi.fn().mockReturnValue(undefined),
    };

    on(event: string, handler: Handler) {
      this.handlers.set(event, handler);
      return this;
    }

    async connect() {
      live.room = this;
      const remoteAudio = {
        kind: actual.Track.Kind.Audio,
        attach: () => document.createElement("audio"),
        detach: () => [],
      };
      // Delivered during connect(), exactly like a real server does for
      // participants who were already in the room.
      this.handlers.get(actual.RoomEvent.TrackSubscribed)?.(
        remoteAudio,
        { source: actual.Track.Source.Microphone },
        { identity: "alice" },
      );
      if (sharing.active) {
        live.streamTrack = {
          kind: actual.Track.Kind.Audio,
          attach: () => document.createElement("audio"),
          detach: () => [],
        };
        this.handlers.get(actual.RoomEvent.TrackSubscribed)?.(
          live.streamTrack,
          { source: actual.Track.Source.ScreenShareAudio },
          { identity: "alice" },
        );
        this.handlers.get(actual.RoomEvent.TrackSubscribed)?.(
          {
            kind: actual.Track.Kind.Video,
            attach: () => document.createElement("video"),
            detach: () => [],
          },
          { source: actual.Track.Source.ScreenShare },
          { identity: "alice" },
        );
      }
    }

    startAudio = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn().mockResolvedValue(undefined);
  }

  return { ...actual, Room: FakeRoom };
});

import { RoomShell } from "./room-shell";

describe("remote audio", () => {
  beforeEach(() => {
    setMicrophoneEnabled.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    sharing.active = false;
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
  });

  async function joinWhileSomeoneShares() {
    sharing.active = true;
    // jsdom has no pointer capture; the viewer uses it to pan.
    const setPointerCapture = vi.fn();
    Object.assign(Element.prototype, { setPointerCapture });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );
    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    return setPointerCapture;
  }

  it("maximizes a shared screen without capturing the pointer away from the button", async () => {
    const setPointerCapture = await joinWhileSomeoneShares();
    const maximize = await screen.findByRole("button", {
      name: /maximize screen share/i,
    });

    await userEvent.click(maximize);

    // Capturing here would redirect the click to the viewer and the button
    // would never fire.
    expect(setPointerCapture).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("button", { name: /exit full screen/i }),
    ).toBeInTheDocument();
  });

  it("falls back to a maximized view when the browser refuses fullscreen", async () => {
    Object.assign(HTMLElement.prototype, {
      requestFullscreen: vi.fn().mockRejectedValue(new TypeError("not granted")),
    });
    await joinWhileSomeoneShares();

    await userEvent.click(
      await screen.findByRole("button", { name: /maximize screen share/i }),
    );

    expect(
      await screen.findByRole("button", { name: /exit full screen/i }),
    ).toBeInTheDocument();
    expect(document.querySelector(".zoom-viewport")).toHaveClass("maximized");

    await userEvent.click(screen.getByRole("button", { name: /exit full screen/i }));
    expect(
      await screen.findByRole("button", { name: /maximize screen share/i }),
    ).toBeInTheDocument();
  });

  it("captures the mic with noise cancellation on, and honours turning it off", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );

    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));

    const toggle = await screen.findByRole("button", {
      name: /turn off noise cancellation/i,
    });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(setMicrophoneEnabled).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({ noiseSuppression: true, echoCancellation: true }),
    );

    // No live track to restart here, so the choice applies on the next unmute.
    await userEvent.click(toggle);
    expect(
      screen.getByRole("button", { name: /turn on noise cancellation/i }),
    ).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: /mute microphone/i }));
    await userEvent.click(screen.getByRole("button", { name: /unmute microphone/i }));
    expect(setMicrophoneEnabled).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({ noiseSuppression: false }),
    );
  });

  it("plays audio from participants who were in the room before we joined", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );

    const { container } = render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));

    expect(await screen.findByText(/ephemeral room active/i)).toBeInTheDocument();
    expect(container.querySelectorAll("audio")).toHaveLength(1);
    expect(container.querySelector("audio")?.dataset.participant).toBe("alice");
  });

  it("deafen silences remote audio independently of the mic", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );

    const { container } = render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    await screen.findByText(/ephemeral room active/i);
    const audio = container.querySelector("audio")!;
    expect(audio.muted).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: /^deafen/i }));
    expect(audio.muted).toBe(true);
    // The mic stays live: deafening does not mute it.
    expect(
      screen.getByRole("button", { name: /mute microphone/i }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^undeafen/i }));
    expect(audio.muted).toBe(false);
  });

  it("lets a viewer mute a stream's sound without silencing voices", async () => {
    await joinWhileSomeoneShares();
    await screen.findByText(/ephemeral room active/i);
    const container = document.body;
    const voice = container.querySelector('audio[data-source="microphone"]') as HTMLAudioElement;
    const stream = container.querySelector('audio[data-source="screen_share_audio"]') as HTMLAudioElement;

    await userEvent.click(screen.getByRole("button", { name: /^mute stream sound/i }));
    expect(stream.muted).toBe(true);
    expect(voice.muted).toBe(false);

    // Deafen then undeafen must not revive a stream the viewer muted.
    await userEvent.click(screen.getByRole("button", { name: /^deafen/i }));
    await userEvent.click(screen.getByRole("button", { name: /^undeafen/i }));
    expect(stream.muted).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: /^unmute stream sound/i }));
    expect(stream.muted).toBe(false);
  });

  it("removes a stream's audio element and button when the share ends", async () => {
    await joinWhileSomeoneShares();
    await screen.findByText(/ephemeral room active/i);
    const stream = document.querySelector('audio[data-source="screen_share_audio"]');
    expect(stream).not.toBeNull();

    // LiveKit has already detached its elements by now, so detach() is empty.
    act(() => {
      live.room!.handlers.get("trackUnsubscribed")?.(
        live.streamTrack,
        { source: "screen_share_audio" },
        { identity: "alice" },
      );
    });

    expect(document.querySelector('audio[data-source="screen_share_audio"]')).toBeNull();
    expect(
      screen.queryByRole("button", { name: /stream sound/i }),
    ).not.toBeInTheDocument();
  });

  it("copies an invite link with the key from inside the room", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );

    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    await userEvent.click(
      await screen.findByRole("button", { name: /copy invite link/i }),
    );

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/room/room_123456#key=key_123456789012345`,
    );
    expect(await screen.findByRole("button", { name: /link copied/i })).toBeInTheDocument();
  });
});

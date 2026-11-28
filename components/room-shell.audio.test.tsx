// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

const setMicrophoneEnabled = vi.hoisted(() => vi.fn());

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
    vi.restoreAllMocks();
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

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

const setMicrophoneEnabled = vi.hoisted(() => vi.fn());
// The local participant's screen share and chat sends, so a test can fail them.
const local = vi.hoisted(() => ({
  setScreenShareEnabled: vi.fn(),
  publishData: vi.fn(),
}));
// When set, someone is already screen sharing at the moment we connect.
const sharing = vi.hoisted(() => ({ active: false }));
type MicTrack = {
  setProcessor: ReturnType<typeof vi.fn>;
  stopProcessor: ReturnType<typeof vi.fn>;
  getProcessor: ReturnType<typeof vi.fn>;
  restartTrack: ReturnType<typeof vi.fn>;
};
// The live fake room and the stream's audio track, so a test can fire events.
const live = vi.hoisted(() => ({
  room: null as null | {
    handlers: Map<string, (...args: unknown[]) => void>;
    remoteParticipants: Map<string, unknown>;
  },
  streamTrack: null as unknown,
  // The local mic track the fake room reports, if a test wants one.
  micTrack: null as null | MicTrack,
  makeMicTrack: (() => null) as unknown as () => MicTrack,
  // Options the last Room was made with, and how many connects should fail.
  options: undefined as unknown,
  failConnects: 0,
  onFailedConnect: () => {},
  // The room's metadata at connect (host decisions) and device switching.
  metadata: undefined as string | undefined,
  switchActiveDevice: vi.fn(),
}));

// Regression test for the "late joiner cannot hear people already in the room" bug:
// LiveKit fires TrackSubscribed for tracks that are already published *while*
// room.connect() is still pending, i.e. before the in-room view exists.
vi.mock("livekit-client", async () => {
  const actual = await vi.importActual<typeof import("livekit-client")>(
    "livekit-client",
  );

  class FakeRoom {
    constructor(options?: unknown) {
      live.options = options;
    }

    static getLocalDevices = vi.fn().mockResolvedValue([
      { deviceId: "default", kind: "audioinput", label: "Default" },
      { deviceId: "mic-usb", kind: "audioinput", label: "USB microphone" },
    ]);

    handlers = new Map<string, Handler>();
    metadata = live.metadata;
    switchActiveDevice = live.switchActiveDevice;
    activeSpeakers: unknown[] = [];
    remoteParticipants = new Map();
    localParticipant = {
      identity: "me",
      name: "Me",
      isScreenShareEnabled: false,
      isMicrophoneEnabled: false,
      attributes: {},
      setMicrophoneEnabled,
      setScreenShareEnabled: local.setScreenShareEnabled,
      publishData: local.publishData,
      getTrackPublication: () =>
        live.micTrack ? { track: live.micTrack } : undefined,
    };

    on(event: string, handler: Handler) {
      this.handlers.set(event, handler);
      return this;
    }

    async connect() {
      if (live.failConnects > 0) {
        live.failConnects -= 1;
        live.onFailedConnect();
        throw new Error("could not establish signal connection");
      }
      live.room = this;
      const remoteAudio = {
        kind: actual.Track.Kind.Audio,
        attach: () => document.createElement("audio"),
        detach: () => [],
        mediaStreamTrack: {},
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

  live.makeMicTrack = () =>
    Object.assign(Object.create(actual.LocalAudioTrack.prototype), {
      setProcessor: vi.fn().mockResolvedValue(undefined),
      stopProcessor: vi.fn().mockResolvedValue(undefined),
      getProcessor: vi.fn().mockReturnValue(undefined),
      restartTrack: vi.fn().mockResolvedValue(undefined),
    });

  return { ...actual, Room: FakeRoom };
});

import { RoomShell } from "./room-shell";

// Calls to the token route only: a room with no host also gets a host claim
// (POST /api/moderate), which these tests are not about.
function tokenCalls(fetchMock: unknown) {
  return (fetchMock as ReturnType<typeof vi.fn>).mock.calls.filter(
    ([url]) => url === "/api/livekit-token",
  );
}

describe("remote audio", () => {
  beforeEach(() => {
    setMicrophoneEnabled.mockReset().mockResolvedValue(undefined);
    local.setScreenShareEnabled.mockReset().mockResolvedValue(undefined);
    local.publishData.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    sharing.active = false;
    live.micTrack = null;
    live.failConnects = 0;
    live.onFailedConnect = () => {};
    live.metadata = undefined;
    live.switchActiveDevice.mockReset().mockResolvedValue(true);
    window.sessionStorage.clear();
    Object.assign(navigator, { permissions: undefined, mediaDevices: undefined });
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

  async function joinRoom() {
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
  }

  it("filters the mic with RNNoise by default, and removes it when turned off", async () => {
    const mic = (live.micTrack = live.makeMicTrack());
    await joinRoom();

    const toggle = await screen.findByRole("button", {
      name: /turn off noise cancellation/i,
    });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    // Raw capture (the browser's own suppression would double-process it).
    expect(setMicrophoneEnabled).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({ noiseSuppression: false, echoCancellation: true }),
    );
    await vi.waitFor(() =>
      expect(mic.setProcessor).toHaveBeenCalledWith(
        expect.objectContaining({ name: "rnnoise" }),
      ),
    );

    await userEvent.click(toggle);
    expect(mic.stopProcessor).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /turn on noise cancellation/i }),
    ).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(
      screen.getByRole("button", { name: /turn on noise cancellation/i }),
    );
    await vi.waitFor(() => expect(mic.setProcessor).toHaveBeenCalledTimes(2));
  });

  it("falls back to the browser's suppression when RNNoise cannot run", async () => {
    const mic = (live.micTrack = live.makeMicTrack());
    mic.setProcessor.mockRejectedValue(new Error("no AudioWorklet"));
    await joinRoom();

    await vi.waitFor(() =>
      expect(mic.restartTrack).toHaveBeenCalledWith(
        expect.objectContaining({ noiseSuppression: true }),
      ),
    );
    // Still in the room with a live mic.
    expect(
      await screen.findByRole("button", { name: /mute microphone/i }),
    ).toBeInTheDocument();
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

  it("puts someone back in the room when they refresh, until they leave on purpose", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );
    const first = render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    await screen.findByText(/ephemeral room active/i);

    // A refresh: the page is gone, a new one loads with no form input.
    first.unmount();
    const second = render(<RoomShell roomId="room_123456" />);
    expect(await screen.findByText(/ephemeral room active/i)).toBeInTheDocument();
    expect(tokenCalls(fetch).at(-1)).toEqual([
      "/api/livekit-token",
      expect.objectContaining({
        body: JSON.stringify({
          roomId: "room_123456",
          roomKey: "key_123456789012345",
          displayName: "Bob",
          // The token of the first join, so the refresh comes back as the
          // same person (and gets back into a locked room).
          previousToken: "t",
        }),
      }),
    ]);

    // Leaving on purpose forgets it: the next load shows the form.
    await userEvent.click(screen.getByRole("button", { name: /leave room/i }));
    second.unmount();
    render(<RoomShell roomId="room_123456" />);
    expect(screen.getByLabelText(/display name/i)).toHaveValue("");
    expect(screen.queryByText(/ephemeral room active/i)).not.toBeInTheDocument();
  });

  it("rejoins listen-only without asking for the microphone again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );
    // Not granted yet, so a normal join would show the microphone explainer.
    Object.assign(navigator, {
      permissions: {
        query: vi.fn().mockResolvedValue({
          state: "prompt",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      },
    });
    const first = render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    await userEvent.click(await screen.findByRole("button", { name: /listen only/i }));
    await screen.findByText(/ephemeral room active/i);

    first.unmount();
    setMicrophoneEnabled.mockClear();
    render(<RoomShell roomId="room_123456" />);
    expect(await screen.findByText(/ephemeral room active/i)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(setMicrophoneEnabled).not.toHaveBeenCalled();
  });

  it("keeps the mic off until the browser allows it, then turns it on by itself", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ token: "t", url: "ws://livekit.test" }),
      }),
    );
    const listeners: Array<() => void> = [];
    const status = {
      state: "denied" as PermissionState,
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
      removeEventListener: vi.fn(),
    };
    Object.assign(navigator, {
      permissions: { query: vi.fn().mockResolvedValue(status) },
    });
    setMicrophoneEnabled.mockRejectedValue(new DOMException("blocked", "NotAllowedError"));

    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Bob");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));

    // In the room, but the mic is off and looks unavailable.
    const mic = await screen.findByRole("button", { name: /unmute microphone/i });
    expect(mic).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/microphone is blocked/i)).toBeInTheDocument();

    // Trying to turn it on while still blocked repeats the reminder.
    await userEvent.click(mic);
    expect(screen.getByText(/microphone is blocked/i)).toBeInTheDocument();

    // The person allows it in the browser: no click needed.
    setMicrophoneEnabled.mockReset().mockResolvedValue(undefined);
    status.state = "granted";
    act(() => listeners.forEach((listener) => listener()));

    await vi.waitFor(() =>
      expect(setMicrophoneEnabled).toHaveBeenCalledWith(true, expect.anything()),
    );
    expect(
      await screen.findByRole("button", { name: /^mute microphone/i }),
    ).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText(/microphone is blocked/i)).not.toBeInTheDocument();
  });

  it("joins under a random name when the display name is left empty", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: "t", url: "ws://livekit.test" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));
    await screen.findByText(/ephemeral room active/i);

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.displayName).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    // The same name is remembered, so a reload keeps it.
    expect(JSON.parse(window.sessionStorage.getItem("natuvella:session:room_123456")!)
      .displayName).toBe(sent.displayName);
  });

  it("lets a listener turn one person's voice down or up, locally", async () => {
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
    await screen.findByText(/ephemeral room active/i);
    const voice = document.querySelector("audio") as HTMLAudioElement;

    // The fake room only lists us; add the speaker so there is a row for them.
    act(() => {
      live.room!.remoteParticipants.set("alice", {
        identity: "alice",
        name: "alice",
        isScreenShareEnabled: false,
      });
      live.room!.handlers.get("participantConnected")?.();
    });
    const slider = await screen.findByRole("slider", { name: /volume for alice/i });
    expect(slider).toHaveValue("100");
    expect(screen.queryByRole("slider", { name: /volume for me/i })).toBeNull();

    fireEvent.change(slider, { target: { value: "50" } });
    expect(voice.volume).toBe(0.5);
    fireEvent.change(slider, { target: { value: "0" } });
    expect(voice.muted).toBe(true);

    // Deafen then undeafen restores the chosen level, not 100 %.
    fireEvent.change(slider, { target: { value: "50" } });
    await userEvent.click(screen.getByRole("button", { name: /^deafen/i }));
    expect(voice.muted).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: /^undeafen/i }));
    expect(voice.muted).toBe(false);
    expect(voice.volume).toBe(0.5);
  });

  it("keeps the voice element silent when LiveKit unmutes it, so voices never play twice", async () => {
    const gains: Array<{ gain: { value: number } }> = [];
    class FakeAudioContext {
      state = "running";
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createMediaStreamSource = () => ({ connect() {}, disconnect() {} });
      createGain = () => {
        const node = { gain: { value: 1 }, connect() {}, disconnect() {} };
        gains.push(node);
        return node;
      };
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("MediaStream", class {});
    await joinRoom();
    await screen.findByText(/ephemeral room active/i);

    const voice = document.querySelector("audio") as HTMLAudioElement;
    // Played through Web Audio: the element itself must make no sound.
    expect(voice.muted).toBe(true);
    expect(voice.volume).toBe(0);
    // What room.startAudio() does to every element once the call is joined.
    voice.muted = false;
    expect(voice.volume).toBe(0);

    // Deafen drives the gain, not the element.
    await userEvent.click(screen.getByRole("button", { name: /^deafen/i }));
    expect(gains.at(-1)!.gain.value).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: /^undeafen/i }));
    expect(gains.at(-1)!.gain.value).toBe(1);
    expect(voice.volume).toBe(0);
  });

  it("does not rejoin a room for which nothing was remembered", async () => {
    render(<RoomShell roomId="room_other_999" />);
    expect(screen.getByLabelText(/display name/i)).toHaveValue("");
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

  describe("lost connection", () => {
    async function joinAndGetRoom() {
      await joinRoom();
      await screen.findByText(/ephemeral room active/i);
      return live.room!;
    }

    const fire = (room: { handlers: Map<string, Handler> }, event: string, ...args: unknown[]) =>
      act(() => room.handlers.get(event)?.(...args));

    it("lets LiveKit retry for 10 minutes instead of its default half minute", async () => {
      await joinAndGetRoom();
      const { ReconnectWindowPolicy } = await import("../lib/reconnect");
      expect(live.options).toMatchObject({ reconnectPolicy: expect.any(ReconnectWindowPolicy) });
    });

    it("keeps the room open with a countdown while LiveKit reconnects", async () => {
      const room = await joinAndGetRoom();
      const { RoomEvent } = await import("livekit-client");

      await fire(room, RoomEvent.Reconnecting);

      expect(screen.getByRole("status")).toHaveTextContent(
        /connection lost\. reconnecting… you stay in the room for (10:00|9:5\d)/i,
      );
      expect(screen.getByText(/ephemeral room active/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /send message/i })).toBeDisabled();
      expect(screen.getByRole("button", { name: /mute microphone/i })).toBeDisabled();

      await fire(room, RoomEvent.Reconnected);

      expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled();
    });

    it("joins again with a fresh token when LiveKit gives up, until it works", async () => {
      const room = await joinAndGetRoom();
      const { RoomEvent, DisconnectReason } = await import("livekit-client");
      const fetchMock = vi.mocked(fetch);
      expect(tokenCalls(fetchMock)).toHaveLength(1);
      // The server is still down for the first attempt.
      live.failConnects = 1;

      await fire(room, RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE);

      expect(screen.getByText(/ephemeral room active/i)).toBeInTheDocument();
      await vi.waitFor(() => expect(live.room).not.toBe(room));
      expect(tokenCalls(fetchMock)).toHaveLength(3);
      await vi.waitFor(() =>
        expect(screen.queryByText(/connection lost/i)).not.toBeInTheDocument(),
      );
      expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled();
      // The mic comes back on, as it was before the drop.
      expect(setMicrophoneEnabled).toHaveBeenCalledTimes(2);
    });

    it("leaves the room after 10 minutes without a connection", async () => {
      const room = await joinAndGetRoom();
      const { RoomEvent } = await import("livekit-client");
      const realNow = Date.now.bind(Date);
      let offset = 0;
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + offset);
      live.failConnects = 100;
      // Ten minutes pass during the first attempt.
      live.onFailedConnect = () => {
        offset = 10 * 60 * 1000;
      };

      await fire(room, RoomEvent.Disconnected);

      expect(
        await screen.findByText(/connection to the room was lost for 10 minutes/i),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /join room/i })).toBeInTheDocument();
      // The person did not leave on purpose: a refresh tries again.
      expect(window.sessionStorage.length).toBeGreaterThan(0);
    });

    it("does not come back after being removed from the room", async () => {
      const room = await joinAndGetRoom();
      const { RoomEvent, DisconnectReason } = await import("livekit-client");

      await fire(room, RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED);

      expect(screen.getByRole("button", { name: /join room/i })).toBeInTheDocument();
      expect(tokenCalls(fetch)).toHaveLength(1);
    });
  });
  describe("errors that do not end the call", () => {
    async function joinWithScreenSharing() {
      Object.assign(navigator, { mediaDevices: { getDisplayMedia: vi.fn() } });
      await joinRoom();
      return screen.findByRole("button", { name: /start screen share/i });
    }

    it("says nothing when the screen picker is closed without choosing", async () => {
      local.setScreenShareEnabled.mockRejectedValue(
        new DOMException("Permission denied by user", "NotAllowedError"),
      );
      await userEvent.click(await joinWithScreenSharing());

      expect(local.setScreenShareEnabled).toHaveBeenCalledWith(
        true,
        expect.anything(),
        expect.anything(),
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /start screen share/i })).toBeInTheDocument();
    });

    it("says so when screen sharing fails for another reason", async () => {
      local.setScreenShareEnabled.mockRejectedValue(new Error("encoder failed"));
      await userEvent.click(await joinWithScreenSharing());

      expect(
        await screen.findByText(/couldn't start screen sharing/i),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /start screen share/i })).toBeInTheDocument();

      // Trying again and succeeding clears the message.
      local.setScreenShareEnabled.mockResolvedValue(undefined);
      await userEvent.click(screen.getByRole("button", { name: /start screen share/i }));
      expect(
        await screen.findByRole("button", { name: /stop screen share/i }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/couldn't start screen sharing/i)).not.toBeInTheDocument();
    });

    it("keeps a message that could not be sent, and says so", async () => {
      local.publishData.mockRejectedValue(new Error("data channel closed"));
      await joinRoom();
      const input = await screen.findByPlaceholderText(/send without history/i);

      await userEvent.type(input, "hello{Enter}");

      expect(await screen.findByText(/message not sent/i)).toBeInTheDocument();
      expect(input).toHaveValue("hello");
      expect(screen.queryByText("hello", { selector: "span" })).not.toBeInTheDocument();
    });

    it("forgets the chat when leaving the room", async () => {
      await joinRoom();
      const input = await screen.findByPlaceholderText(/send without history/i);
      await userEvent.type(input, "hello{Enter}");
      expect(await screen.findByText("hello", { selector: "span" })).toBeInTheDocument();
      expect(input).toHaveValue("");

      await userEvent.click(screen.getByRole("button", { name: /leave room/i }));
      await userEvent.click(await screen.findByRole("button", { name: /join room/i }));

      await screen.findByText(/ephemeral room active/i);
      expect(screen.queryByText("hello", { selector: "span" })).not.toBeInTheDocument();
    });
  });
  describe("chat flood limit", () => {
    it("holds back our own messages past the burst, and says so", async () => {
      await joinRoom();
      const input = await screen.findByPlaceholderText(/send without history/i);
      for (let i = 1; i <= 5; i += 1) {
        await userEvent.type(input, `m${i}{Enter}`);
      }
      expect(local.publishData).toHaveBeenCalledTimes(5);

      await userEvent.type(input, "m6{Enter}");
      expect(local.publishData).toHaveBeenCalledTimes(5);
      expect(await screen.findByText(/sending messages too fast/i)).toBeInTheDocument();
      expect(input).toHaveValue("m6");

      // A second later it goes out, and the warning goes away.
      vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1500);
      await userEvent.type(input, "{Enter}");
      expect(local.publishData).toHaveBeenCalledTimes(6);
      expect(screen.queryByText(/sending messages too fast/i)).not.toBeInTheDocument();
    });

    it("drops someone else's messages past the burst", async () => {
      await joinRoom();
      await screen.findByText(/ephemeral room active/i);
      const alice = { identity: "alice", name: "Alice" };
      act(() => {
        for (let i = 1; i <= 8; i += 1) {
          live.room!.handlers.get("dataReceived")?.(
            new TextEncoder().encode(`spam ${i}`),
            alice,
            undefined,
            "chat",
          );
        }
      });
      expect(screen.getByText("spam 5", { selector: "span" })).toBeInTheDocument();
      expect(screen.queryByText("spam 6", { selector: "span" })).not.toBeInTheDocument();
    });
  });

  describe("audio devices", () => {
    it("switches the live microphone to the chosen device", async () => {
      live.micTrack = live.makeMicTrack();
      await joinRoom();
      await userEvent.click(await screen.findByRole("button", { name: /audio devices/i }));
      const select = await screen.findByLabelText(/^microphone$/i);
      await screen.findByRole("option", { name: "USB microphone" });

      await userEvent.selectOptions(select, "mic-usb");

      expect(live.switchActiveDevice).toHaveBeenCalledWith("audioinput", "mic-usb", true);
      expect(select).toHaveValue("mic-usb");
    });

    it("uses the chosen microphone the next time the mic is turned on", async () => {
      await joinRoom();
      await userEvent.click(await screen.findByRole("button", { name: /audio devices/i }));
      await screen.findByRole("option", { name: "USB microphone" });
      await userEvent.selectOptions(screen.getByLabelText(/^microphone$/i), "mic-usb");
      // No mic track yet: nothing to switch, only remembered.
      expect(live.switchActiveDevice).not.toHaveBeenCalled();

      setMicrophoneEnabled.mockClear();
      await userEvent.click(screen.getByRole("button", { name: /mute microphone/i }));
      await userEvent.click(await screen.findByRole("button", { name: /unmute microphone/i }));
      expect(setMicrophoneEnabled).toHaveBeenLastCalledWith(
        true,
        expect.objectContaining({ deviceId: { exact: "mic-usb" } }),
      );
    });

    it("puts the previous choice back when switching fails", async () => {
      live.micTrack = live.makeMicTrack();
      live.switchActiveDevice.mockRejectedValue(new Error("device busy"));
      await joinRoom();
      await userEvent.click(await screen.findByRole("button", { name: /audio devices/i }));
      await screen.findByRole("option", { name: "USB microphone" });
      await userEvent.selectOptions(screen.getByLabelText(/^microphone$/i), "mic-usb");

      expect(await screen.findByText(/couldn't switch the microphone/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^microphone$/i)).toHaveValue("");
    });
  });

  describe("host controls", () => {
    function stubServer() {
      const fetchMock = vi.fn(async (url: string) =>
        url === "/api/livekit-token"
          ? { ok: true, json: async () => ({ token: "t", url: "ws://livekit.test" }) }
          : { ok: true, json: async () => ({ ok: true }) },
      );
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }

    // host: who the room's metadata names as host when we connect.
    async function joinWithHost(host: string | null, locked = false) {
      live.metadata = JSON.stringify({ locked, removed: [], host });
      const fetchMock = stubServer();
      window.history.replaceState(null, "", "/room/room_123456#key=key_123456789012345");
      render(<RoomShell roomId="room_123456" />);
      await userEvent.click(screen.getByRole("button", { name: /join room/i }));
      await screen.findByText(locked ? /room locked/i : /ephemeral room active/i);
      return fetchMock;
    }

    function addParticipant(identity: string, name: string) {
      act(() => {
        live.room!.remoteParticipants.set(identity, {
          identity,
          name,
          isScreenShareEnabled: false,
          isMicrophoneEnabled: true,
          attributes: {},
          joinedAt: new Date(0),
        });
        live.room!.handlers.get("participantConnected")?.({ identity });
      });
    }

    function bodyOf(fetchMock: ReturnType<typeof stubServer>, url: string) {
      const call = fetchMock.mock.calls.filter(([called]) => called === url).at(-1) as
        | [string, RequestInit]
        | undefined;
      return call ? JSON.parse(call[1].body as string) : undefined;
    }

    function moderationCalls(fetchMock: ReturnType<typeof stubServer>) {
      return fetchMock.mock.calls
        .filter(([called]) => called === "/api/moderate")
        .map((call) => JSON.parse((call as unknown as [string, RequestInit])[1].body as string));
    }

    it("has no host link: the join sends no host key", async () => {
      const fetchMock = await joinWithHost("me");
      expect(bodyOf(fetchMock, "/api/livekit-token")).not.toHaveProperty("hostKey");
    });

    it("makes the first person to join a new room its host", async () => {
      live.metadata = undefined;
      const fetchMock = stubServer();
      window.history.replaceState(null, "", "/room/room_123456#key=key_123456789012345");
      render(<RoomShell roomId="room_123456" />);
      await userEvent.click(screen.getByRole("button", { name: /join room/i }));
      await screen.findByText(/ephemeral room active/i);

      // Asks the server, proving who we are with our room token.
      await vi.waitFor(() =>
        expect(bodyOf(fetchMock, "/api/moderate")).toMatchObject({
          action: "claim",
          token: "t",
          roomId: "room_123456",
          roomKey: "key_123456789012345",
        }),
      );
      expect(screen.queryByRole("button", { name: /lock room/i })).not.toBeInTheDocument();

      // The server records it in the room's metadata, which every tab sees.
      act(() => {
        live.room!.handlers.get("roomMetadataChanged")?.(
          JSON.stringify({ locked: false, removed: [], host: "me" }),
        );
      });
      expect(await screen.findByRole("button", { name: /^lock room$/i })).toBeInTheDocument();
      expect(screen.getByLabelText("Host")).toBeInTheDocument();
    });

    it("lets the host lock the room with its room token", async () => {
      const fetchMock = await joinWithHost("me");

      await userEvent.click(screen.getByRole("button", { name: /^lock room$/i }));
      expect(bodyOf(fetchMock, "/api/moderate")).toMatchObject({
        action: "lock",
        token: "t",
        roomId: "room_123456",
        roomKey: "key_123456789012345",
      });

      // Every tab learns about the lock from the room's metadata.
      act(() => {
        live.room!.handlers.get("roomMetadataChanged")?.(
          JSON.stringify({ locked: true, removed: [], host: "me" }),
        );
      });
      expect(await screen.findByText(/room locked/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /unlock room/i })).toBeInTheDocument();
    });

    it("gives guests no lock button but shows them the room is locked", async () => {
      await joinWithHost("room_x_alice", true);
      addParticipant("room_x_alice", "Alice");
      expect(screen.queryByRole("button", { name: /lock room/i })).not.toBeInTheDocument();
    });

    it("lets the host mute and, after confirming, remove a guest", async () => {
      const fetchMock = await joinWithHost("me");
      addParticipant("room_x_alice", "Alice");

      await userEvent.click(await screen.findByRole("button", { name: /mute alice/i }));
      expect(bodyOf(fetchMock, "/api/moderate")).toMatchObject({
        action: "mute",
        identity: "room_x_alice",
      });

      await userEvent.click(screen.getByRole("button", { name: /remove alice/i }));
      expect(bodyOf(fetchMock, "/api/moderate").action).toBe("mute");
      await userEvent.click(screen.getByRole("button", { name: /remove\?/i }));
      expect(bodyOf(fetchMock, "/api/moderate")).toMatchObject({
        action: "remove",
        identity: "room_x_alice",
      });
    });

    it("shows guests the crown on the host and no host actions", async () => {
      const fetchMock = await joinWithHost("room_x_alice");
      addParticipant("room_x_alice", "Alice");
      const before = moderationCalls(fetchMock).length;
      expect(await screen.findByLabelText("Host")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /remove alice/i })).not.toBeInTheDocument();
      // The host is here: nobody else asks to be host.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(moderationCalls(fetchMock)).toHaveLength(before);
    });

    it("takes over as host a few seconds after the host leaves", async () => {
      const fetchMock = await joinWithHost("room_x_alice");
      addParticipant("room_x_alice", "Alice");
      // Someone who joined after us does not take over: we were here longer.
      act(() => {
        live.room!.remoteParticipants.set("room_x_bob", {
          identity: "room_x_bob",
          name: "Bob",
          isScreenShareEnabled: false,
          isMicrophoneEnabled: true,
          attributes: {},
          joinedAt: new Date(Date.now() + 60_000),
        });
        live.room!.handlers.get("participantConnected")?.({ identity: "room_x_bob" });
      });
      const before = moderationCalls(fetchMock).length;

      vi.useFakeTimers();
      try {
        act(() => {
          live.room!.remoteParticipants.delete("room_x_alice");
          live.room!.handlers.get("participantDisconnected")?.({ identity: "room_x_alice" });
        });
        // A host reloading the page gets a moment to come back first.
        act(() => vi.advanceTimersByTime(5_000));
        expect(moderationCalls(fetchMock)).toHaveLength(before);
        act(() => vi.advanceTimersByTime(5_000));
        expect(moderationCalls(fetchMock).at(-1)).toMatchObject({ action: "claim", token: "t" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("tells a removed guest, and does not put them back on refresh", async () => {
      await joinWithHost("room_x_alice");
      act(() => {
        live.room!.handlers.get("disconnected")?.(4); // DisconnectReason.PARTICIPANT_REMOVED
      });
      expect(await screen.findByText(/the host removed you/i)).toBeInTheDocument();
      expect(window.sessionStorage.length).toBe(0);
    });
  });
});

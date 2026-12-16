"use client";

import { MonitorUp } from "lucide-react";
import {
  type AudioCaptureOptions,
  type DisconnectReason,
  LocalAudioTrack,
  LocalTrack,
  Participant,
  RemoteTrack,
  Room,
  RoomEvent,
  ScreenSharePresets,
  Track,
} from "livekit-client";
import { type FormEvent, useEffect, useRef, useState } from "react";

import {
  appendChatMessage,
  CHAT_TOPIC,
  decodeChatMessage,
  encodeChatMessage,
} from "../lib/chat";
import { randomName } from "../lib/names";
import {
  isLostConnection,
  outageStartedAt,
  RECONNECT_WINDOW_MS,
  ReconnectWindowPolicy,
  retryDelaySince,
} from "../lib/reconnect";
import { createRnnoiseProcessor } from "../lib/rnnoise";
import { onSpeakerAudioState, resumeSpeakerAudio } from "../lib/speaker-audio";
import {
  clearSession,
  loadSession,
  saveSession,
  type SavedSession,
} from "../lib/session";
import { playJoinTone, playLeaveTone } from "../lib/tones";
import { CallControls } from "./room/call-controls";
import { type ChatMessage, ChatPanel } from "./room/chat-panel";
import { JoinCard, MicIntroDialog } from "./room/join-card";
import { type ParticipantView, ParticipantsPanel } from "./room/participants-panel";
import { ReconnectBanner } from "./room/reconnect-banner";
import { RoomTopbar } from "./room/room-topbar";
import { ScreenTrack } from "./room/screen-track";
import { useMicPermission } from "./room/use-mic-permission";
import { useRemoteAudio } from "./room/use-remote-audio";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

type TokenResponse = {
  token: string;
  url: string;
};

// Noise cancellation normally comes from RNNoise (lib/rnnoise.ts), which runs
// on the user's device and is much better than the browser's own suppression
// at clicks and keystrokes. The browser's suppression (voiceIsolation is a
// stronger, experimental mode that browsers without it ignore) is only the
// fallback when RNNoise cannot run, so by default it is off to avoid
// processing the voice twice.
function micOptions(browserSuppression = false): AudioCaptureOptions {
  return {
    noiseSuppression: browserSuppression,
    echoCancellation: true,
    autoGainControl: true,
    voiceIsolation: browserSuppression,
  };
}

// Closing the browser's screen picker without choosing is not an error.
function isCancelledPicker(error: unknown) {
  return error instanceof DOMException && error.name === "NotAllowedError";
}

export function RoomShell({
  roomId,
}: {
  roomId: string;
}) {
  const roomRef = useRef<Room | null>(null);
  const autoJoinedRef = useRef(false);
  const audio = useRemoteAudio();
  const [speakerBlocked, setSpeakerBlocked] = useState(false);
  const [roomKey, setRoomKey] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [error, setError] = useState("");
  const [participants, setParticipants] = useState<ParticipantView[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [muted, setMuted] = useState(false);
  // True once we are fully in the room, so join/leave tones only play for
  // people arriving or leaving after us, never for the initial roster or
  // while we ourselves are leaving.
  const tonesReadyRef = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [micIntro, setMicIntro] = useState(false);
  // One line under the stage for anything that went wrong but did not end
  // the call (microphone blocked, a message not sent, and so on).
  const [notice, setNotice] = useState("");
  const [noiseCancellation, setNoiseCancellation] = useState(true);
  // True while the mic is captured with the browser's own suppression, which
  // is the fallback for when RNNoise is unavailable.
  const browserSuppressionRef = useRef(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  // getDisplayMedia is missing on iOS and most phone browsers: viewers can
  // still watch a share there, they just can't start one.
  const [canShare, setCanShare] = useState(false);
  const [screenTrack, setScreenTrack] = useState<LocalTrack | RemoteTrack | null>(
    null,
  );

  // A dropped connection (ours or the server's) keeps us in the room view and
  // retries for RECONNECT_WINDOW_MS. LiveKit retries first, with the same
  // session; if it gives up (for example its token expired while offline),
  // the page joins again with a fresh token, within the same window.
  // outageStartRef is when the current drop began (null while connected).
  const [reconnectDeadline, setReconnectDeadline] = useState<number | null>(null);
  const outageStartRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | undefined>(undefined);
  const retryCountRef = useRef(0);
  const rejoiningRef = useRef(false);
  // What we joined with, for joining again; null once we left on purpose.
  const credentialsRef = useRef<SavedSession | null>(null);
  const rejoinRef = useRef<() => Promise<void>>(async () => {});
  const reconnecting = reconnectDeadline !== null;

  const connected = connectionState === "connected";

  // The mic stays off until the browser allows it. When that happens while we
  // are in a room without a live mic, turn it on without another click.
  const micPermission = useMicPermission(() => {
    const room = roomRef.current;
    if (room && !room.localParticipant.isMicrophoneEnabled) {
      void enableMicrophone(room);
    }
  });
  // Only a known "denied" or "prompt" makes the mic look unavailable; where the
  // browser cannot tell us, it behaves as before.
  const micAllowed = micPermission === "granted" || micPermission === "unknown";

  useEffect(() => {
    // Browser-only capability, known only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanShare(typeof navigator.mediaDevices?.getDisplayMedia === "function");
  }, []);

  // Web Audio only starts after a user gesture; tell the person when it has not.
  useEffect(() => onSpeakerAudioState((running) => setSpeakerBlocked(!running)), []);

  useEffect(() => {
    return () => {
      credentialsRef.current = null;
      window.clearTimeout(retryTimerRef.current);
      void roomRef.current?.disconnect(true);
      roomRef.current = null;
    };
  }, []);

  // While LiveKit retries it watches the network itself. Once the page has
  // taken over (roomRef is cleared), try again as soon as the network is back.
  useEffect(() => {
    const onOnline = () => {
      if (outageStartRef.current !== null && roomRef.current === null) {
        retryCountRef.current = 0;
        void rejoinRef.current();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Invite link for this room, key in the fragment (#key=) so it is never sent
  // to the server; whoever opens it lands on the join form with the key filled.
  async function copyInviteLink() {
    const url = `${window.location.origin}/room/${roomId}#key=${encodeURIComponent(roomKey)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setNotice("Couldn't copy the link. Copy it from the address bar instead.");
    }
  }

  function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return beginJoin({ roomKey, displayName });
  }

  async function beginJoin(given: SavedSession) {
    // The name is optional: fill in a random one so everyone has a label.
    const credentials = {
      ...given,
      displayName: given.displayName.trim() || randomName(),
    };
    setDisplayName(credentials.displayName);
    // Browsers show their own microphone prompt and a page cannot replace it.
    // When it is about to appear, explain it first so it isn't a surprise.
    try {
      const status = await navigator.permissions?.query({
        name: "microphone" as PermissionName,
      });
      if (status?.state === "prompt") {
        setMicIntro(true);
        return;
      }
    } catch {
      // Permissions API unavailable for "microphone": just join.
    }
    await startJoin(true, credentials);
  }

  async function startJoin(
    withMic: boolean,
    credentials: SavedSession = { roomKey, displayName },
  ) {
    resumeSpeakerAudio();
    setMicIntro(false);
    setConnectionState("connecting");
    setError("");
    setNotice("");

    try {
      await connectToRoom(credentials, withMic);
      tonesReadyRef.current = true;
      credentialsRef.current = { ...credentials, listenOnly: !withMic };
      saveSession(roomId, credentialsRef.current);
      setConnectionState("connected");
    } catch (caught) {
      // A remembered key that no longer works must not retry on every refresh.
      clearSession(roomId);
      setConnectionState("error");
      setError(caught instanceof Error ? caught.message : "Unable to join.");
    }
  }

  async function connectToRoom(credentials: SavedSession, withMic: boolean) {
    const response = await fetch("/api/livekit-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomId,
        roomKey: credentials.roomKey,
        displayName: credentials.displayName,
      }),
    });

    if (response.status === 429) {
      // Cloudflare's rate-limiting rule blocks for 10 seconds.
      throw new Error("Too many attempts. Wait a few seconds and try again.");
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      throw new Error(body?.error ?? "Unable to join this room.");
    }

    const { token, url } = (await response.json()) as TokenResponse;
    const room = new Room({
      adaptiveStream: { pixelDensity: "screen" },
      dynacast: true,
      stopLocalTrackOnUnpublish: true,
      reconnectPolicy: new ReconnectWindowPolicy(),
    });

    roomRef.current = room;
    bindRoomEvents(room);
    try {
      await room.connect(url, token);
    } catch {
      // LiveKit refuses a full room (room.max_participants in livekit.yaml)
      // with the same bare websocket error as an unreachable server, so name
      // both instead of showing its internal message.
      throw new Error(
        "Could not connect to the room. It may be full, or the voice server may be unreachable. Try again in a moment.",
      );
    }
    await room.startAudio();
    if (withMic) {
      await enableMicrophone(room);
    } else {
      setMuted(true);
    }
    refreshParticipants(room);
  }

  function beginOutage() {
    // People reappearing as we reconnect are not new arrivals: no tones.
    tonesReadyRef.current = false;
    if (outageStartRef.current === null) {
      outageStartRef.current = outageStartedAt();
      setReconnectDeadline(outageStartRef.current + RECONNECT_WINDOW_MS);
    }
  }

  function stopReconnecting() {
    window.clearTimeout(retryTimerRef.current);
    outageStartRef.current = null;
    retryCountRef.current = 0;
    setReconnectDeadline(null);
  }

  function endOutage(room: Room) {
    stopReconnecting();
    tonesReadyRef.current = true;
    refreshParticipants(room);
  }

  // LiveKit gave up on the old session: join again with a fresh token, as long
  // as the window since the drop began is not used up.
  function scheduleRejoin() {
    const delay =
      outageStartRef.current === null
        ? 0
        : retryDelaySince(retryCountRef.current, outageStartRef.current);
    window.clearTimeout(retryTimerRef.current);
    if (delay === null) {
      giveUp();
      return;
    }
    retryTimerRef.current = window.setTimeout(() => void rejoinRef.current(), delay);
  }

  async function attemptRejoin() {
    const credentials = credentialsRef.current;
    if (rejoiningRef.current || !credentials || outageStartRef.current === null) {
      return;
    }
    rejoiningRef.current = true;
    window.clearTimeout(retryTimerRef.current);
    try {
      await connectToRoom(credentials, !muted);
      if (!credentialsRef.current) {
        // Left (or the page closed) while this attempt was under way.
        const room = roomRef.current;
        roomRef.current = null;
        await room?.disconnect(true);
        return;
      }
      endOutage(roomRef.current!);
    } catch {
      // Drop the half-made room without it counting as a new disconnect.
      const failed = roomRef.current;
      roomRef.current = null;
      void failed?.disconnect(true);
      retryCountRef.current += 1;
      if (credentialsRef.current) {
        scheduleRejoin();
      }
    } finally {
      rejoiningRef.current = false;
    }
  }

  function giveUp() {
    stopReconnecting();
    credentialsRef.current = null;
    resetRoomView();
    // The session is kept, so a refresh once the network is back joins again.
    setConnectionState("error");
    setError("The connection to the room was lost for 10 minutes. Join again when you're back online.");
  }

  // The one way out of a room's view, whatever ended it (leaving, a final
  // disconnect, or a connection lost for too long): back to how the page was
  // before joining. Chat goes too, since it only lives while we are in the room.
  function resetRoomView() {
    tonesReadyRef.current = false;
    setScreenTrack(null);
    setSharing(false);
    setParticipants([]);
    setMessages([]);
    setNotice("");
    audio.reset();
  }

  // A refused or missing microphone must not stop someone from joining and
  // listening: stay connected, muted, and say why.
  async function enableMicrophone(room: Room) {
    try {
      await room.localParticipant.setMicrophoneEnabled(
        true,
        micOptions(browserSuppressionRef.current),
      );
      setMuted(false);
      setNotice("");
      const track = room.localParticipant.getTrackPublication(
        Track.Source.Microphone,
      )?.track;
      if (track instanceof LocalAudioTrack) {
        // The mic works without it, so a filter failure must not read as a
        // blocked microphone.
        await applyNoiseCancellation(track, noiseCancellation).catch(() =>
          setNotice("Noise cancellation isn't available in this browser."),
        );
      }
    } catch {
      setMuted(true);
      setNotice(
        "Microphone is blocked. Allow it in your browser's site settings to talk.",
      );
    }
  }

  function bindRoomEvents(room: Room) {
    room
      .on(RoomEvent.ParticipantConnected, () => {
        // Participants already in the room arrive during connect(): no tone
        // for them, only for people who join while we are here.
        if (tonesReadyRef.current && !audio.isDeafened()) {
          playJoinTone();
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.ParticipantDisconnected, () => {
        if (tonesReadyRef.current && !audio.isDeafened()) {
          playLeaveTone();
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.ActiveSpeakersChanged, () => refreshParticipants(room))
      .on(RoomEvent.AudioPlaybackStatusChanged, () =>
        setAudioBlocked(!room.canPlaybackAudio),
      )
      .on(RoomEvent.TrackMuted, () => refreshParticipants(room))
      .on(RoomEvent.TrackUnmuted, () => refreshParticipants(room))
      .on(RoomEvent.LocalTrackPublished, (publication) => {
        if (publication.source === Track.Source.ScreenShare && publication.track) {
          setScreenTrack(publication.track);
          setSharing(true);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.LocalTrackUnpublished, (publication) => {
        if (publication.source === Track.Source.ScreenShare) {
          setScreenTrack(null);
          setSharing(false);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (publication.source === Track.Source.ScreenShare) {
          setScreenTrack(track);
        }
        audio.attach(track, publication.source, participant.identity);
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        audio.detach(track, publication.source);
        if (publication.source === Track.Source.ScreenShare) {
          setScreenTrack(null);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== CHAT_TOPIC) {
          return;
        }
        const decoded = decodeChatMessage(payload);
        if (!decoded) {
          return;
        }
        setMessages((current) =>
          appendChatMessage(current, {
            id: crypto.randomUUID(),
            sender: participant?.name || participant?.identity || "Friend",
            text: decoded,
            mine: false,
          }),
        );
      })
      .on(RoomEvent.SignalReconnecting, beginOutage)
      .on(RoomEvent.Reconnecting, beginOutage)
      .on(RoomEvent.Reconnected, () => endOutage(room))
      .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        // A failed rejoin attempt's room, one already replaced, or one we
        // left on purpose (leaveRoom clears roomRef first) is not news.
        if (room !== roomRef.current || rejoiningRef.current) {
          return;
        }
        if (credentialsRef.current && isLostConnection(reason)) {
          // Stay in the room view (chat, volumes, deafen) and keep trying.
          roomRef.current = null;
          beginOutage();
          setScreenTrack(null);
          setSharing(false);
          audio.forgetStreamAudio();
          scheduleRejoin();
          return;
        }
        roomRef.current = null;
        resetRoomView();
        setConnectionState("idle");
      });
  }

  function refreshParticipants(room: Room) {
    const active = new Set(room.activeSpeakers.map((speaker) => speaker.identity));
    const all: Participant[] = [
      room.localParticipant,
      ...Array.from(room.remoteParticipants.values()),
    ];

    setParticipants(
      all.map((participant) => ({
        identity: participant.identity,
        name: participant.name || participant.identity,
        isLocal: participant.identity === room.localParticipant.identity,
        isSpeaking: active.has(participant.identity),
        isSharing: participant.isScreenShareEnabled,
      })),
    );
  }

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) {
      return;
    }
    if (muted) {
      await enableMicrophone(room);
      return;
    }
    try {
      await room.localParticipant.setMicrophoneEnabled(false);
      setMuted(true);
    } catch {
      setNotice("Couldn't mute the microphone. Try again.");
    }
  }

  // Puts RNNoise on the mic track (or takes it off). If RNNoise cannot run in
  // this browser, falls back to the browser's own suppression instead.
  async function applyNoiseCancellation(track: LocalAudioTrack, on: boolean) {
    if (!on) {
      await track.stopProcessor();
      if (browserSuppressionRef.current) {
        await track.restartTrack(micOptions(false));
        browserSuppressionRef.current = false;
      }
      return;
    }
    if (track.getProcessor()) {
      return;
    }
    try {
      if (browserSuppressionRef.current) {
        await track.restartTrack(micOptions(false));
        browserSuppressionRef.current = false;
      }
      await track.setProcessor(createRnnoiseProcessor());
    } catch {
      await track.restartTrack(micOptions(true));
      browserSuppressionRef.current = true;
    }
  }

  // Applies to the live mic track, so it works mid-call. With no track yet
  // (listen-only, or never unmuted) the choice is used the next time the
  // microphone is enabled.
  async function toggleNoiseCancellation() {
    const next = !noiseCancellation;
    setNoiseCancellation(next);
    const track = roomRef.current?.localParticipant.getTrackPublication(
      Track.Source.Microphone,
    )?.track;
    if (!(track instanceof LocalAudioTrack)) {
      return;
    }
    try {
      await applyNoiseCancellation(track, next);
    } catch {
      setNoiseCancellation(!next);
      setNotice("Couldn't change noise cancellation. Try again.");
    }
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room) {
      return;
    }
    const next = !sharing;
    try {
      await room.localParticipant.setScreenShareEnabled(
        next,
        {
          audio: true,
          selfBrowserSurface: "include",
          systemAudio: "include",
          // Capture at 1080p30 and tell the encoder text legibility matters
          // more than smooth motion.
          resolution: ScreenSharePresets.h1080fps30.resolution,
          contentHint: "detail",
        },
        {
          // LiveKit defaults to 1080p15 @ 2.5 Mbps plus a low-res simulcast
          // layer that viewers with a smaller stage get switched to (blurry
          // text). Publish a single full-quality layer instead.
          screenShareEncoding: ScreenSharePresets.h1080fps30.encoding,
          screenShareSimulcastLayers: [],
        },
      );
      setSharing(next);
      // An earlier failed attempt's message no longer applies.
      setNotice("");
    } catch (caught) {
      if (!isCancelledPicker(caught)) {
        setNotice(
          next
            ? "Couldn't start screen sharing. Try again."
            : "Couldn't stop screen sharing. Try again.",
        );
      }
    }
  }

  async function leaveRoom() {
    // Leaving on purpose: a refresh after this shows the join form again.
    clearSession(roomId);
    credentialsRef.current = null;
    stopReconnecting();
    const room = roomRef.current;
    // Cleared first, so this room's Disconnected event is ignored.
    roomRef.current = null;
    resetRoomView();
    setConnectionState("idle");
    await room?.disconnect(true);
  }

  // Resolves true once the message is out, so the chat input can clear.
  async function sendMessage(text: string): Promise<boolean> {
    const room = roomRef.current;
    if (!room || reconnecting) {
      return false;
    }
    try {
      await room.localParticipant.publishData(encodeChatMessage(text), {
        reliable: true,
        topic: CHAT_TOPIC,
      });
    } catch {
      setNotice("Message not sent. Try again.");
      return false;
    }
    setMessages((current) =>
      appendChatMessage(current, {
        id: crypto.randomUUID(),
        sender: displayName.trim() || "You",
        text,
        mine: true,
      }),
    );
    return true;
  }

  const heading = connected
    ? "Room live"
    : connectionState === "connecting"
      ? "Joining"
      : "Join private room";

  // Pick the key up from the URL fragment (never sent to the server), then
  // remove it from the address bar so it doesn't linger in screenshots/history.
  // With no fragment, a refresh of a tab that was in this room rejoins it.
  useEffect(() => {
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("key");
    if (fromHash) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRoomKey(fromHash);
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      return;
    }
    const saved = loadSession(roomId);
    if (saved && !autoJoinedRef.current) {
      // Once only: React runs effects twice in development.
      autoJoinedRef.current = true;
      setRoomKey(saved.roomKey);
      setDisplayName(saved.displayName);
      void (saved.listenOnly ? startJoin(false, saved) : beginJoin(saved));
    }
    // Runs once on load. beginJoin only uses the credentials passed to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rejoinRef.current = attemptRejoin;
  });

  // The audio sink must sit at the same position in every view, so React keeps
  // the same DOM node across the join transition (see useRemoteAudio).
  const audioSink = <div aria-hidden="true" ref={audio.sinkRef} />;

  if (!connected) {
    return (
      <>
        <main className="app-shell">
          <RoomTopbar status="Room key required" />
          <section className="stage">
            <JoinCard
              connecting={connectionState === "connecting"}
              displayName={displayName}
              error={error}
              heading={heading}
              onDisplayNameChange={setDisplayName}
              onRoomKeyChange={setRoomKey}
              onSubmit={joinRoom}
              roomId={roomId}
              roomKey={roomKey}
            />
          </section>
        </main>
        {audioSink}
        {micIntro ? (
          <MicIntroDialog
            onContinue={() => void startJoin(true)}
            onListenOnly={() => void startJoin(false)}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <main className="app-shell">
        <RoomTopbar status="Ephemeral room active" />
        <section className="room-layout">
          <ParticipantsPanel
            onVolumeChange={audio.setVolume}
            participants={participants}
            volumes={audio.volumes}
          />

          <section className="stage" aria-label="Screen share stage">
            {screenTrack ? (
              <ScreenTrack track={screenTrack} />
            ) : (
              <div className="empty-stage">
                <MonitorUp size={42} />
                <h2>No screen is being shared.</h2>
                <p>
                  Voice is live. Start screen sharing when you want the room to
                  focus on what you are working on.
                </p>
              </div>
            )}

            {reconnectDeadline !== null ? (
              <ReconnectBanner deadline={reconnectDeadline} />
            ) : null}
            {(audioBlocked || speakerBlocked) && !reconnecting ? (
              <button
                className="button audio-unlock"
                onClick={() => {
                  void roomRef.current?.startAudio();
                  resumeSpeakerAudio();
                }}
                type="button"
              >
                Tap to enable audio
              </button>
            ) : null}
            {notice ? (
              <p className="mic-notice" role="status">
                {notice}
              </p>
            ) : null}

            <CallControls
              canShare={canShare}
              deafened={audio.deafened}
              linkCopied={linkCopied}
              micAllowed={micAllowed}
              muted={muted}
              noiseCancellation={noiseCancellation}
              onCopyInvite={() => void copyInviteLink()}
              onLeave={() => void leaveRoom()}
              onToggleDeafen={audio.toggleDeafen}
              onToggleMute={() => void toggleMute()}
              onToggleNoiseCancellation={() => void toggleNoiseCancellation()}
              onToggleScreenShare={() => void toggleScreenShare()}
              onToggleStreamMute={audio.toggleStreamMute}
              reconnecting={reconnecting}
              sharing={sharing}
              streamHasAudio={audio.streamHasAudio}
              streamMuted={audio.streamMuted}
            />
          </section>

          <ChatPanel
            disabled={reconnecting}
            messages={messages}
            onSend={sendMessage}
          />
        </section>
      </main>
      {audioSink}
    </>
  );
}

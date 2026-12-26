"use client";

import {
  type AudioCaptureOptions,
  DisconnectReason,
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
  createChatRateLimiter,
  CHAT_TOPIC,
  decodeChatMessage,
  encodeChatMessage,
} from "../lib/chat";
import { randomName } from "../lib/names";
import { hostClaimDelay, type PresentParticipant } from "../lib/host";
import { EMPTY_ROOM_STATE, parseRoomState, type RoomState } from "../lib/room-state";
import {
  isLostConnection,
  outageStartedAt,
  RECONNECT_WINDOW_MS,
  ReconnectWindowPolicy,
  retryDelaySince,
} from "../lib/reconnect";
import { createRnnoiseProcessor } from "../lib/rnnoise";
import { ShareStage } from "../lib/screen-share";
import {
  canChooseSpeaker,
  onSpeakerAudioState,
  resumeSpeakerAudio,
  setSpeakerDevice,
} from "../lib/speaker-audio";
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
import { type SidePanel, SidePanelTabs } from "./room/side-panel-tabs";
import { VoiceTiles } from "./room/voice-tiles";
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
// deviceId is the microphone chosen in the device menu ("" = default). It
// must go into every restart too: LiveKit falls back to the default device
// when a restart's options name none.
function micOptions(browserSuppression: boolean, deviceId: string): AudioCaptureOptions {
  return {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    noiseSuppression: browserSuppression,
    echoCancellation: true,
    autoGainControl: true,
    voiceIsolation: browserSuppression,
  };
}

const TOO_FAST = "You're sending messages too fast. Wait a moment.";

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
  // Who the host is and what they decided, from the LiveKit room's metadata.
  // The first person to join becomes host (lib/host.ts); nobody else asks.
  const [roomState, setRoomState] = useState<RoomState>(EMPTY_ROOM_STATE);
  const roomStateRef = useRef<RoomState>(EMPTY_ROOM_STATE);
  // Our own participant identity in the room, "" while not in one.
  const [localIdentity, setLocalIdentity] = useState("");
  const isHost = roomState.host !== null && roomState.host === localIdentity;
  // Waits to take over as host from a host who left (see considerHostClaim).
  const hostClaimTimerRef = useRef<number | undefined>(undefined);
  // The token of our last join, so a rejoin comes back as the same person
  // (same identity: volumes stay, and a locked room lets us back in).
  const lastTokenRef = useRef<string | undefined>(undefined);
  const isHostRef = useRef(false);
  const [displayName, setDisplayName] = useState("");
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [error, setError] = useState("");
  const [participants, setParticipants] = useState<ParticipantView[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Narrow screens show one side panel at a time, picked with tabs; wide ones
  // show both. Unread counts chat that arrived while the chat was not shown.
  const [sidePanel, setSidePanel] = useState<SidePanel>("people");
  const sidePanelRef = useRef<SidePanel>("people");
  const [unread, setUnread] = useState(0);
  // Incoming chat per sender, and our own, so nobody can flood the room.
  const [chatLimits] = useState(() => ({
    incoming: createChatRateLimiter(),
    outgoing: createChatRateLimiter(),
  }));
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
  // Devices chosen in the device menu, "" for the system default. They last
  // for this tab, across leaving and joining again, and are never stored.
  const [micId, setMicId] = useState("");
  const micIdRef = useRef("");
  const [speakerId, setSpeakerId] = useState("");
  const [speakerChoosable, setSpeakerChoosable] = useState(false);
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
  // Every live share in the order it started; the stage shows the newest.
  // Normally there is only one (the server stops the older share), but for a
  // moment there can be two.
  const [stage] = useState(() => new ShareStage<LocalTrack | RemoteTrack>());
  // Our own screen-share video, so its unpublish can take it off the stage.
  const localShareRef = useRef<LocalTrack | null>(null);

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
    setSpeakerChoosable(canChooseSpeaker());
  }, []);

  // Web Audio only starts after a user gesture; tell the person when it has not.
  useEffect(() => onSpeakerAudioState((running) => setSpeakerBlocked(!running)), []);

  useEffect(() => {
    return () => {
      credentialsRef.current = null;
      window.clearTimeout(retryTimerRef.current);
      window.clearTimeout(hostClaimTimerRef.current);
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
      credentialsRef.current = {
        ...credentials,
        listenOnly: !withMic,
        token: lastTokenRef.current,
      };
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
        previousToken: lastTokenRef.current ?? credentials.token,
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
    lastTokenRef.current = token;
    const room = new Room({
      adaptiveStream: { pixelDensity: "screen" },
      dynacast: true,
      stopLocalTrackOnUnpublish: true,
      reconnectPolicy: new ReconnectWindowPolicy(),
      // A speaker chosen before (re)joining also applies to voices that
      // arrive later (their muted elements and the screen share's sound).
      audioOutput: speakerId ? { deviceId: speakerId } : undefined,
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
    setLocalIdentity(room.localParticipant.identity);
    applyRoomState(room.metadata);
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
    considerHostClaim(room);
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
    clearStage();
    setSharing(false);
    setParticipants([]);
    setMessages([]);
    showSidePanel("people");
    setUnread(0);
    chatLimits.incoming.reset();
    chatLimits.outgoing.reset();
    window.clearTimeout(hostClaimTimerRef.current);
    setLocalIdentity("");
    applyRoomState(undefined);
    setNotice("");
    audio.reset();
  }

  // A refused or missing microphone must not stop someone from joining and
  // listening: stay connected, muted, and say why.
  async function enableMicrophone(room: Room) {
    try {
      await room.localParticipant.setMicrophoneEnabled(
        true,
        micOptions(browserSuppressionRef.current, micIdRef.current),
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
      .on(RoomEvent.RoomMetadataChanged, (metadata) => applyRoomState(metadata))
      .on(RoomEvent.ParticipantConnected, (participant) => {
        // Someone the host removed, back with their old token: the host's
        // tab sends them out again.
        if (
          isHostRef.current &&
          roomStateRef.current.removed.includes(participant.identity)
        ) {
          void moderate("remove", participant.identity);
        }
        // Participants already in the room arrive during connect(): no tone
        // for them, only for people who join while we are here.
        if (tonesReadyRef.current && !audio.isDeafened()) {
          playJoinTone();
        }
        refreshParticipants(room);
        considerHostClaim(room);
      })
      .on(RoomEvent.ParticipantDisconnected, () => {
        if (tonesReadyRef.current && !audio.isDeafened()) {
          playLeaveTone();
        }
        refreshParticipants(room);
        // If that was the host, whoever has been here longest takes over.
        considerHostClaim(room);
      })
      .on(RoomEvent.ActiveSpeakersChanged, () => refreshParticipants(room))
      .on(RoomEvent.AudioPlaybackStatusChanged, () =>
        setAudioBlocked(!room.canPlaybackAudio),
      )
      .on(RoomEvent.TrackMuted, (publication, participant) => {
        if (publication.source === Track.Source.ScreenShare) {
          // A muted share shows nothing; the stage moves to a live one.
          if (publication.track) {
            // Every published track is a local or a remote one.
            stage.remove(publication.track as LocalTrack | RemoteTrack);
            showStage();
          }
          // We never mute our own share: this is the server stopping it
          // because someone else started sharing (app/api/screen-share).
          if (participant === room.localParticipant) {
            void stopReplacedShare(room);
          }
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackUnmuted, (publication, participant) => {
        if (
          publication.source === Track.Source.ScreenShare &&
          publication.track &&
          participant !== room.localParticipant
        ) {
          stage.add(publication.track as RemoteTrack);
          showStage();
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.LocalTrackPublished, (publication) => {
        if (publication.source === Track.Source.ScreenShare && publication.track) {
          localShareRef.current = publication.track;
          stage.add(publication.track);
          showStage();
          setSharing(true);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.LocalTrackUnpublished, (publication) => {
        if (publication.source === Track.Source.ScreenShare) {
          const track = publication.track ?? localShareRef.current;
          if (track) {
            stage.remove(track);
          }
          localShareRef.current = null;
          showStage();
          setSharing(false);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (publication.source === Track.Source.ScreenShare) {
          stage.add(track);
          showStage();
        }
        audio.attach(track, publication.source, participant.identity);
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        audio.detach(track, publication.source);
        if (publication.source === Track.Source.ScreenShare) {
          stage.remove(track);
          showStage();
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== CHAT_TOPIC) {
          return;
        }
        const decoded = decodeChatMessage(payload);
        // A sender over the limit is dropped quietly: anyone can send any
        // number of packets, not only through our input.
        if (!decoded || !chatLimits.incoming.allow(participant?.identity ?? "")) {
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
        // Matches the width where globals.css starts showing both panels.
        const bothShown = window.matchMedia?.("(min-width: 1021px)").matches;
        if (sidePanelRef.current !== "chat" && !bothShown) {
          setUnread((current) => current + 1);
        }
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
          clearStage();
          setSharing(false);
          audio.forgetStreamAudio();
          scheduleRejoin();
          return;
        }
        roomRef.current = null;
        resetRoomView();
        if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
          // Not back in automatically, and no way back as the same person.
          clearSession(roomId);
          credentialsRef.current = null;
          lastTokenRef.current = undefined;
          setConnectionState("error");
          setError("The host removed you from this room.");
          return;
        }
        setConnectionState("idle");
      });
  }

  function showSidePanel(panel: SidePanel) {
    sidePanelRef.current = panel;
    setSidePanel(panel);
    if (panel === "chat") {
      setUnread(0);
    }
  }

  function showStage() {
    setScreenTrack(stage.current());
  }

  function clearStage() {
    stage.clear();
    localShareRef.current = null;
    setScreenTrack(null);
  }

  // Someone else started sharing and the server stopped our share: end the
  // capture (the browser's "sharing this screen" bar goes away) and say why.
  async function stopReplacedShare(room: Room) {
    const sharer = Array.from(room.remoteParticipants.values()).find(
      (participant) => participant.isScreenShareEnabled,
    );
    try {
      await room.localParticipant.setScreenShareEnabled(false);
    } catch {
      // Already muted at the server, so nobody sees it either way.
    }
    setSharing(false);
    setNotice(
      `${sharer?.name || "Someone else"} started sharing, so your screen share stopped.`,
    );
  }

  // One share per room: right after we start sharing, the server stops
  // anyone else's share (app/api/screen-share). If this request fails, our
  // share still runs and the stage shows the newest share.
  async function claimScreen() {
    try {
      await fetch("/api/screen-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          roomKey: credentialsRef.current?.roomKey ?? roomKey,
          token: lastTokenRef.current,
        }),
      });
    } catch {
      // See above: nothing for the person to do.
    }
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
        isHost: participant.identity === roomStateRef.current.host,
        micOn: participant.isMicrophoneEnabled,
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
        await track.restartTrack(micOptions(false, micIdRef.current));
        browserSuppressionRef.current = false;
      }
      return;
    }
    if (track.getProcessor()) {
      return;
    }
    try {
      if (browserSuppressionRef.current) {
        await track.restartTrack(micOptions(false, micIdRef.current));
        browserSuppressionRef.current = false;
      }
      await track.setProcessor(createRnnoiseProcessor());
    } catch {
      await track.restartTrack(micOptions(true, micIdRef.current));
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

  function applyRoomState(metadata: string | undefined) {
    const next = parseRoomState(metadata);
    roomStateRef.current = next;
    const room = roomRef.current;
    isHostRef.current =
      next.host !== null && next.host === room?.localParticipant.identity;
    setRoomState(next);
    if (room) {
      // The crown follows the host.
      refreshParticipants(room);
      considerHostClaim(room);
    }
  }

  // Everyone in the room as we see it, with when they joined.
  function presentParticipants(room: Room): PresentParticipant[] {
    return [room.localParticipant, ...Array.from(room.remoteParticipants.values())].map(
      (participant) => ({
        identity: participant.identity,
        joinedAtSeconds: Math.floor(
          (participant.joinedAt?.getTime() ?? Date.now()) / 1000,
        ),
      }),
    );
  }

  // The first person to join a room becomes its host, and when the host
  // leaves, whoever has been in the room the longest takes over (lib/host.ts).
  // Run whenever who is here or who is host changes; only the one person it
  // applies to asks the server, which checks the same rule. A host who
  // disappeared gets a few seconds to come back (a page reload) first.
  function considerHostClaim(room: Room) {
    window.clearTimeout(hostClaimTimerRef.current);
    if (room !== roomRef.current || outageStartRef.current !== null) {
      return;
    }
    const delay = hostClaimDelay(
      roomStateRef.current,
      presentParticipants(room),
      room.localParticipant.identity,
    );
    if (delay === null) {
      return;
    }
    hostClaimTimerRef.current = window.setTimeout(() => {
      if (
        room === roomRef.current &&
        outageStartRef.current === null &&
        hostClaimDelay(
          roomStateRef.current,
          presentParticipants(room),
          room.localParticipant.identity,
        ) !== null
      ) {
        // Quietly: if someone else got there first, the metadata says so.
        void postModeration("claim").catch(() => undefined);
      }
    }, delay);
  }

  function postModeration(
    action: "claim" | "lock" | "unlock" | "remove" | "mute",
    identity?: string,
  ) {
    return fetch("/api/moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Our room token proves who is asking; the server checks that we are
      // the host (or, for claim, that we may become host).
      body: JSON.stringify({ roomId, roomKey, token: lastTokenRef.current, action, identity }),
    });
  }

  // Host actions go through the app server, which checks that we are the host
  // and uses LiveKit's server API (app/api/moderate). Lock changes reach every
  // tab, this one included, as a room metadata change.
  async function moderate(action: "lock" | "unlock" | "remove" | "mute", identity?: string) {
    try {
      const response = await postModeration(action, identity);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setNotice(
          response.status === 429
            ? "Too many attempts. Wait a few seconds and try again."
            : (body?.error ?? "That didn't work. Try again."),
        );
      }
    } catch {
      setNotice("That didn't work. Try again.");
    }
  }

  // Switches the live mic (keeping noise cancellation), or remembers the
  // choice for the next time the mic is turned on.
  async function chooseMic(deviceId: string) {
    const previous = micIdRef.current;
    micIdRef.current = deviceId;
    setMicId(deviceId);
    const room = roomRef.current;
    if (!room || !room.localParticipant.getTrackPublication(Track.Source.Microphone)) {
      return;
    }
    try {
      await room.switchActiveDevice("audioinput", deviceId || "default", Boolean(deviceId));
    } catch {
      micIdRef.current = previous;
      setMicId(previous);
      setNotice("Couldn't switch the microphone. Try again.");
    }
  }

  // Voices play through Web Audio (lib/speaker-audio), the screen share's
  // sound through its element, which LiveKit moves.
  async function chooseSpeaker(deviceId: string) {
    const previous = speakerId;
    setSpeakerId(deviceId);
    setSpeakerDevice(deviceId);
    try {
      await roomRef.current?.switchActiveDevice("audiooutput", deviceId || "default");
    } catch {
      setSpeakerId(previous);
      setSpeakerDevice(previous);
      setNotice("Couldn't switch the speaker. Try again.");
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
      if (next) {
        void claimScreen();
      }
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
    // Others would drop it anyway; say so and keep the draft instead.
    if (!chatLimits.outgoing.allow("")) {
      setNotice(TOO_FAST);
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
    setNotice((current) => (current === TOO_FAST ? "" : current));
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
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fromHash = fragment.get("key");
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
          <section className="stage stage-join">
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
      <main className="app-shell in-room">
        <RoomTopbar
          status={roomState.locked ? "Room locked" : "Ephemeral room active"}
        />
        <section className="room-layout" data-panel={sidePanel}>
          <section className="stage" aria-label="Call stage">
            {screenTrack ? (
              <ScreenTrack
                audioMuted={audio.streamMuted}
                hasAudio={audio.streamHasAudio}
                onToggleAudio={audio.toggleStreamMute}
                track={screenTrack}
              />
            ) : (
              <VoiceTiles participants={participants} />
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
              canChooseSpeaker={speakerChoosable}
              canShare={canShare}
              deafened={audio.deafened}
              micAllowed={micAllowed}
              micId={micId}
              muted={muted}
              noiseCancellation={noiseCancellation}
              onChooseMic={(deviceId) => void chooseMic(deviceId)}
              onChooseSpeaker={(deviceId) => void chooseSpeaker(deviceId)}
              onLeave={() => void leaveRoom()}
              onToggleDeafen={audio.toggleDeafen}
              onToggleMute={() => void toggleMute()}
              onToggleNoiseCancellation={() => void toggleNoiseCancellation()}
              onToggleScreenShare={() => void toggleScreenShare()}
              reconnecting={reconnecting}
              sharing={sharing}
              speakerId={speakerId}
            />
          </section>

          <SidePanelTabs
            onSelect={showSidePanel}
            peopleCount={participants.length}
            selected={sidePanel}
            unread={unread}
          />

          <ParticipantsPanel
            canModerate={isHost && !reconnecting}
            isHost={isHost}
            linkCopied={linkCopied}
            lockDisabled={reconnecting}
            locked={roomState.locked}
            onCopyInvite={() => void copyInviteLink()}
            onMute={(identity) => void moderate("mute", identity)}
            onRemove={(identity) => void moderate("remove", identity)}
            onToggleLock={() => void moderate(roomState.locked ? "unlock" : "lock")}
            onVolumeChange={audio.setVolume}
            participants={participants}
            volumes={audio.volumes}
          />

          <ChatPanel
            disabled={reconnecting}
            messages={messages}
            onSend={sendMessage}
            selected={sidePanel === "chat"}
          />
        </section>
      </main>
      {audioSink}
    </>
  );
}

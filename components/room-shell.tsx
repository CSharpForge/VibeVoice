"use client";

import {
  AudioLines,
  Check,
  Headphones,
  HeadphoneOff,
  KeyRound,
  Link2,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  MonitorUp,
  PhoneOff,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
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
import Link from "next/link";
import { appendChatMessage } from "../lib/chat";
import { randomName } from "../lib/names";
import {
  isLostConnection,
  outageStartedAt,
  RECONNECT_WINDOW_MS,
  ReconnectWindowPolicy,
  retryDelaySince,
} from "../lib/reconnect";
import { createRnnoiseProcessor } from "../lib/rnnoise";
import {
  closeSpeakerAudio,
  createSpeakerOutput,
  onSpeakerAudioState,
  resumeSpeakerAudio,
  type SpeakerOutput,
} from "../lib/speaker-audio";
import {
  clearSession,
  loadSession,
  saveSession,
  type SavedSession,
} from "../lib/session";
import { playJoinTone, playLeaveTone } from "../lib/tones";
import {
  clampZoom,
  INITIAL_ZOOM,
  MIN_ZOOM,
  zoomAt,
  type ZoomState,
} from "../lib/zoom";
import { FormEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

type ParticipantView = {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  isSharing: boolean;
};

type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  mine: boolean;
};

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

export function RoomShell({
  roomId,
}: {
  roomId: string;
}) {
  const roomRef = useRef<Room | null>(null);
  const audioSinkRef = useRef<HTMLDivElement | null>(null);
  const autoJoinedRef = useRef(false);
  // Local-only level for each person's voice, in percent (100 = normal).
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const volumesRef = useRef<Record<string, number>>({});
  // Voices are played through Web Audio so they can go past 100 %; the page
  // holds one output per voice element.
  const outputsRef = useRef(new Map<HTMLMediaElement, SpeakerOutput>());
  const [speakerBlocked, setSpeakerBlocked] = useState(false);
  // The browser's microphone permission for this site ("unknown" where the
  // Permissions API cannot report it). The mic stays off until it is granted.
  const [micPermission, setMicPermission] = useState<PermissionState | "unknown">(
    "unknown",
  );
  const enableMicrophoneRef = useRef<(room: Room) => Promise<void>>(async () => {});
  // LiveKit detaches a track's elements itself before TrackUnsubscribed fires,
  // so track.detach() returns nothing by then: remember ours to remove them.
  const attachedAudioRef = useRef(new Map<RemoteTrack, HTMLMediaElement>());
  const [roomKey, setRoomKey] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [error, setError] = useState("");
  const [participants, setParticipants] = useState<ParticipantView[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [muted, setMuted] = useState(false);
  // Deafened = we stop hearing others (local only). Independent of the mic.
  const [deafened, setDeafened] = useState(false);
  const deafenedRef = useRef(false);
  // Viewer-side mute for someone's shared-screen sound only; voices keep playing.
  // Local to this browser: the sharer keeps sending it for everyone else.
  const [streamMuted, setStreamMuted] = useState(false);
  const streamMutedRef = useRef(false);
  const [streamHasAudio, setStreamHasAudio] = useState(false);
  // True once we are fully in the room, so join/leave tones only play for
  // people arriving or leaving after us, never for the initial roster or
  // while we ourselves are leaving.
  const tonesReadyRef = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [micIntro, setMicIntro] = useState(false);
  const [micNotice, setMicNotice] = useState("");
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
  // Only a known "denied" or "prompt" makes the mic look unavailable; where the
  // browser cannot tell us, it behaves as before.
  const micAllowed = micPermission === "granted" || micPermission === "unknown";

  useEffect(() => {
    // Browser-only capability, known only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanShare(typeof navigator.mediaDevices?.getDisplayMedia === "function");
  }, []);

  // Follow the browser's microphone permission. When it becomes granted while
  // we are in a room without a live mic (the person just allowed it in the
  // address bar or site settings), turn the mic on without another click.
  useEffect(() => {
    let status: PermissionStatus | undefined;
    let cancelled = false;
    const onChange = () => {
      if (!status) {
        return;
      }
      setMicPermission(status.state);
      const room = roomRef.current;
      if (status.state === "granted" && room && !room.localParticipant.isMicrophoneEnabled) {
        void enableMicrophoneRef.current(room);
      }
    };
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((result) => {
        if (cancelled) {
          return;
        }
        setMicPermission(result.state);
        result.addEventListener("change", onChange);
        status = result;
      })
      .catch(() => {
        // Not every browser can report the microphone permission.
      });
    return () => {
      cancelled = true;
      status?.removeEventListener("change", onChange);
    };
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
      setMicNotice("Couldn't copy the link. Copy it from the address bar instead.");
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
    setMicNotice("");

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

  function endOutage(room: Room) {
    window.clearTimeout(retryTimerRef.current);
    outageStartRef.current = null;
    retryCountRef.current = 0;
    setReconnectDeadline(null);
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
    window.clearTimeout(retryTimerRef.current);
    outageStartRef.current = null;
    retryCountRef.current = 0;
    credentialsRef.current = null;
    setReconnectDeadline(null);
    resetRoomView();
    // The session is kept, so a refresh once the network is back joins again.
    setConnectionState("error");
    setError("The connection to the room was lost for 10 minutes. Join again when you're back online.");
  }

  function resetRoomView() {
    tonesReadyRef.current = false;
    setScreenTrack(null);
    setSharing(false);
    setParticipants([]);
    deafenedRef.current = false;
    setDeafened(false);
    streamMutedRef.current = false;
    setStreamMuted(false);
    setStreamHasAudio(false);
    outputsRef.current.forEach((output) => output.dispose());
    outputsRef.current.clear();
    closeSpeakerAudio();
    volumesRef.current = {};
    setVolumes({});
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
      setMicNotice("");
      const track = room.localParticipant.getTrackPublication(
        Track.Source.Microphone,
      )?.track;
      if (track instanceof LocalAudioTrack) {
        // The mic works without it, so a filter failure must not read as a
        // blocked microphone.
        await applyNoiseCancellation(track, noiseCancellation).catch(() =>
          setMicNotice("Noise cancellation isn't available in this browser."),
        );
      }
    } catch {
      setMuted(true);
      setMicNotice(
        "Microphone is blocked. Allow it in your browser's site settings to talk.",
      );
    }
  }

  function bindRoomEvents(room: Room) {
    room
      .on(RoomEvent.ParticipantConnected, () => {
        // Participants already in the room arrive during connect(): no tone
        // for them, only for people who join while we are here.
        if (tonesReadyRef.current && !deafenedRef.current) {
          playJoinTone();
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.ParticipantDisconnected, () => {
        if (tonesReadyRef.current && !deafenedRef.current) {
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
        if (track.kind === Track.Kind.Audio && audioSinkRef.current) {
          const element = track.attach();
          element.dataset.participant = participant.identity;
          element.dataset.source = publication.source;
          if (publication.source !== Track.Source.ScreenShareAudio) {
            outputsRef.current.set(
              element,
              createSpeakerOutput(element, track.mediaStreamTrack),
            );
          }
          // LiveKit resets muted on attach; honour the current mute state.
          applyMute(element);
          if (publication.source === Track.Source.ScreenShareAudio) {
            setStreamHasAudio(true);
          }
          audioSinkRef.current.appendChild(element);
          attachedAudioRef.current.set(track, element);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        const detached = track.detach();
        detached.forEach((element) => element.remove());
        const attached = attachedAudioRef.current.get(track);
        attached?.remove();
        attachedAudioRef.current.delete(track);
        [...detached, attached].forEach((element) => {
          if (element) {
            outputsRef.current.get(element)?.dispose();
            outputsRef.current.delete(element);
          }
        });
        if (publication.source === Track.Source.ScreenShareAudio) {
          setStreamHasAudio(false);
        }
        if (publication.source === Track.Source.ScreenShare) {
          setScreenTrack(null);
        }
        refreshParticipants(room);
      })
      .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== "chat") {
          return;
        }
        const decoded = decodeMessage(payload);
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
        // A failed rejoin attempt's room, or one already replaced, is not news.
        if (room !== roomRef.current || rejoiningRef.current) {
          return;
        }
        if (credentialsRef.current && isLostConnection(reason)) {
          // Stay in the room view (chat, volumes, deafen) and keep trying.
          roomRef.current = null;
          beginOutage();
          setScreenTrack(null);
          setSharing(false);
          setStreamHasAudio(false);
          scheduleRejoin();
          return;
        }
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

  // Silences every remote audio element, including ones attached later (see
  // TrackSubscribed). Only affects this listener; the mic is untouched.
  function toggleDeafen() {
    const next = !deafened;
    deafenedRef.current = next;
    setDeafened(next);
    applyMuteToAll();
  }

  // Silences only the shared-screen sound, so deafen and stream mute stay
  // independent: undeafening never revives a muted stream.
  function toggleStreamMute() {
    const next = !streamMuted;
    streamMutedRef.current = next;
    setStreamMuted(next);
    applyMuteToAll();
  }

  function applyMute(element: HTMLMediaElement) {
    const isStream = element.dataset.source === Track.Source.ScreenShareAudio;
    const silenced = deafenedRef.current || (isStream && streamMutedRef.current);
    const output = outputsRef.current.get(element);
    if (!output) {
      // The shared screen's sound plays straight from its element.
      element.muted = silenced;
      return;
    }
    const percent = volumesRef.current[element.dataset.participant ?? ""] ?? 100;
    output.setGain(silenced ? 0 : percent / 100);
  }

  // Adjusts one person's voice for this listener only.
  function setVolume(identity: string, percent: number) {
    volumesRef.current = { ...volumesRef.current, [identity]: percent };
    setVolumes(volumesRef.current);
    applyMuteToAll();
  }

  function applyMuteToAll() {
    audioSinkRef.current
      ?.querySelectorAll("audio")
      .forEach((element) => applyMute(element));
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
    await room.localParticipant.setMicrophoneEnabled(false);
    setMuted(true);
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
      setMicNotice("Couldn't change noise cancellation. Try again.");
    }
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room) {
      return;
    }
    await room.localParticipant.setScreenShareEnabled(
      !sharing,
      {
        audio: true,
        selfBrowserSurface: "include",
        systemAudio: "include",
        // Capture at 1080p30 and tell the encoder text legibility matters more
        // than smooth motion.
        resolution: ScreenSharePresets.h1080fps30.resolution,
        contentHint: "detail",
      },
      {
        // LiveKit defaults to 1080p15 @ 2.5 Mbps plus a low-res simulcast layer
        // that viewers with a smaller stage get switched to (blurry text).
        // Publish a single full-quality layer instead.
        screenShareEncoding: ScreenSharePresets.h1080fps30.encoding,
        screenShareSimulcastLayers: [],
      },
    );
    setSharing(!sharing);
  }

  async function leaveRoom() {
    // Leaving on purpose: a refresh after this shows the join form again.
    clearSession(roomId);
    credentialsRef.current = null;
    window.clearTimeout(retryTimerRef.current);
    outageStartRef.current = null;
    retryCountRef.current = 0;
    setReconnectDeadline(null);
    tonesReadyRef.current = false;
    await roomRef.current?.disconnect(true);
    roomRef.current = null;
    setConnectionState("idle");
    setScreenTrack(null);
    setSharing(false);
    setParticipants([]);
    deafenedRef.current = false;
    setDeafened(false);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    const room = roomRef.current;
    if (!text || !room || reconnecting) {
      return;
    }
    const payload = new TextEncoder().encode(text);
    await room.localParticipant.publishData(payload, {
      reliable: true,
      topic: "chat",
    });
    setMessages((current) =>
      appendChatMessage(current, {
        id: crypto.randomUUID(),
        sender: displayName.trim() || "You",
        text,
        mine: true,
      }),
    );
    setDraft("");
  }

  const heading = useMemo(() => {
    if (connected) {
      return "Room live";
    }
    if (connectionState === "connecting") {
      return "Joining";
    }
    return "Join private room";
  }, [connected, connectionState]);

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
    enableMicrophoneRef.current = enableMicrophone;
    rejoinRef.current = attemptRejoin;
  });

  // Remote audio is attached from RoomEvent.TrackSubscribed, which LiveKit fires for
  // already-published tracks while room.connect() is still pending (before we are
  // "connected"). This container must therefore exist in every view, at the same
  // position in the tree so React keeps the same DOM node across the join transition.
  const audioSink = <div aria-hidden="true" ref={audioSinkRef} />;

  if (!connected) {
    return (
      <>
      <main className="app-shell">
        <header className="topbar">
          <Link className="brand" href="/">
            <span className="brand-mark">
              <Sparkles size={18} />
            </span>
            <span>Natuvella</span>
          </Link>
          <div className="privacy-chip">
            <ShieldCheck size={16} />
            Room key required
          </div>
        </header>

        <section className="stage">
          <form className="join-card" onSubmit={joinRoom}>
            <p className="kicker">Room {roomId}</p>
            <h1>{heading}</h1>
            <p>
              Your name and key are used only to enter this LiveKit room. No
              account is created.{" "}
              <a href="/privacy" rel="noreferrer" target="_blank">
                Privacy notice
              </a>
            </p>
            <div className="form-stack">
              <div className="field">
                <label htmlFor="display-name">Display name (optional)</label>
                <input
                  className="input"
                  id="display-name"
                  maxLength={42}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Leave empty for a random name"
                  value={displayName}
                />
              </div>
              <div className="field">
                <label htmlFor="room-key">Room key</label>
                <input
                  className="input"
                  id="room-key"
                  onChange={(event) => setRoomKey(event.target.value)}
                  placeholder="Paste room key"
                  required
                  value={roomKey}
                />
              </div>
              <button
                className="button"
                disabled={connectionState === "connecting"}
                type="submit"
              >
                <KeyRound size={18} />
                {connectionState === "connecting" ? "Joining" : "Join room"}
              </button>
              {error ? <p className="error">{error}</p> : null}
            </div>
          </form>
        </section>
      </main>
      {audioSink}
      {micIntro ? (
        <div className="modal-backdrop">
          <div
            aria-labelledby="mic-intro-title"
            aria-modal="true"
            className="modal"
            role="dialog"
          >
            <Mic size={28} />
            <h2 id="mic-intro-title">Allow your microphone</h2>
            <p>
              Natuvella needs your microphone so the room can hear you. Your
              browser will ask for permission next: choose <strong>Allow</strong>.
              Audio goes only to people in this room and is never recorded.
            </p>
            <div className="modal-actions">
              <button
                autoFocus
                className="button"
                onClick={() => void startJoin(true)}
                type="button"
              >
                Continue
              </button>
              <button
                className="button secondary"
                onClick={() => void startJoin(false)}
                type="button"
              >
                Listen only
              </button>
            </div>
          </div>
        </div>
      ) : null}
      </>
    );
  }

  return (
    <>
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">
            <Sparkles size={18} />
          </span>
          <span>Natuvella</span>
        </Link>
        <div className="privacy-chip">
          <ShieldCheck size={16} />
          Ephemeral room active
        </div>
      </header>

      <section className="room-layout">
        <aside className="participants-panel" aria-label="Participants">
          <div className="panel-title">
            <span>People</span>
            <span>{participants.length}</span>
          </div>
          <div className="participant-list">
            {participants.map((participant) => (
              <div className="participant" key={participant.identity}>
                <div className="avatar">{participant.name.slice(0, 1)}</div>
                <div className="participant-name">
                  {participant.name}
                  {participant.isLocal ? " (you)" : ""}
                </div>
                {participant.isSpeaking ? <Mic size={14} /> : null}
                {participant.isSharing ? <MonitorUp size={14} /> : null}
                {participant.isLocal ? null : (
                  <input
                    aria-label={`Volume for ${participant.name}`}
                    aria-valuetext={`${volumes[participant.identity] ?? 100}%`}
                    className="volume"
                    max={200}
                    min={0}
                    onChange={(event) =>
                      setVolume(participant.identity, Number(event.target.value))
                    }
                    step={5}
                    title={`${volumes[participant.identity] ?? 100}% (only you hear this change)`}
                    type="range"
                    value={volumes[participant.identity] ?? 100}
                  />
                )}
              </div>
            ))}
          </div>
        </aside>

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
          {micNotice ? (
            <p className="mic-notice" role="status">
              {micNotice}
            </p>
          ) : null}

          <div className="controls" aria-label="Call controls">
            <button
              aria-disabled={micAllowed ? undefined : true}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              className={muted ? "icon-button danger" : "icon-button active"}
              disabled={reconnecting}
              onClick={toggleMute}
              title={
                micAllowed
                  ? muted
                    ? "Unmute microphone"
                    : "Mute microphone"
                  : "Microphone is off until you allow it in your browser"
              }
              type="button"
            >
              {muted ? <MicOff /> : <Mic />}
            </button>
            <button
              aria-label={deafened ? "Undeafen (hear others)" : "Deafen (stop hearing others)"}
              aria-pressed={deafened}
              className={deafened ? "icon-button danger" : "icon-button active"}
              onClick={toggleDeafen}
              title={deafened ? "Undeafen (hear others)" : "Deafen (stop hearing others)"}
              type="button"
            >
              {deafened ? <HeadphoneOff /> : <Headphones />}
            </button>
            {streamHasAudio ? (
              <button
                aria-label={streamMuted ? "Unmute stream sound" : "Mute stream sound"}
                aria-pressed={streamMuted}
                className={streamMuted ? "icon-button danger" : "icon-button active"}
                onClick={toggleStreamMute}
                title={streamMuted ? "Unmute stream sound" : "Mute stream sound"}
                type="button"
              >
                {streamMuted ? <VolumeX /> : <Volume2 />}
              </button>
            ) : null}
            <button
              aria-label={
                noiseCancellation
                  ? "Turn off noise cancellation"
                  : "Turn on noise cancellation"
              }
              aria-pressed={noiseCancellation}
              className={noiseCancellation ? "icon-button active" : "icon-button"}
              onClick={() => void toggleNoiseCancellation()}
              title={
                noiseCancellation
                  ? "Noise cancellation on"
                  : "Noise cancellation off"
              }
              type="button"
            >
              <AudioLines />
            </button>
            {canShare ? (
              <button
                aria-label={sharing ? "Stop screen share" : "Start screen share"}
                className={sharing ? "icon-button active" : "icon-button"}
                disabled={reconnecting}
                onClick={toggleScreenShare}
                title={sharing ? "Stop screen share" : "Start screen share"}
                type="button"
              >
                <MonitorUp />
              </button>
            ) : null}
            <button
              aria-label={linkCopied ? "Link copied" : "Copy invite link (includes key)"}
              className={linkCopied ? "icon-button active" : "icon-button"}
              onClick={() => void copyInviteLink()}
              title={linkCopied ? "Link copied" : "Copy invite link (includes key)"}
              type="button"
            >
              {linkCopied ? <Check /> : <Link2 />}
            </button>
            <button
              aria-label="Leave room"
              className="icon-button danger"
              onClick={leaveRoom}
              title="Leave room"
              type="button"
            >
              <PhoneOff />
            </button>
          </div>
        </section>

        <aside className="chat-panel" aria-label="Ephemeral chat">
          <div className="panel-title">
            <span>Ephemeral chat</span>
            <Users size={16} />
          </div>
          <div className="messages" role="log">
            {messages.length === 0 ? (
              <p className="note">
                Messages appear here only while this browser tab is in the room.
              </p>
            ) : (
              messages.map((message) => (
                <div className="message" key={message.id}>
                  <strong>{message.mine ? "You" : message.sender}</strong>
                  <span>{message.text}</span>
                </div>
              ))
            )}
          </div>
          <form className="chat-form" onSubmit={sendMessage}>
            <input
              className="input"
              maxLength={500}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Send without history"
              value={draft}
            />
            <button
              aria-label="Send message"
              className="button"
              disabled={reconnecting}
              title={reconnecting ? "Reconnecting…" : undefined}
              type="submit"
            >
              <Send size={18} />
            </button>
          </form>
        </aside>
      </section>
    </main>
    {audioSink}
    </>
  );
}

// Counts down the time left before a lost connection means leaving the room.
function ReconnectBanner({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  return (
    <p className="reconnect-banner" role="status">
      <span className="reconnect-spinner" aria-hidden="true" />
      Connection lost. Reconnecting… you stay in the room for {minutes}:{seconds}
    </p>
  );
}

function ScreenTrack({ track }: { track: LocalTrack | RemoteTrack }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const [zoom, setZoom] = useState<ZoomState>(INITIAL_ZOOM);
  const [fullscreen, setFullscreen] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return;
    }

    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  // Wheel zoom toward the cursor. Registered natively because React's onWheel
  // is passive and cannot stop the page from scrolling.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const rect = viewport!.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.002);
      setZoom((current) =>
        zoomAt(
          current,
          factor,
          event.clientX - rect.left,
          event.clientY - rect.top,
          rect.width,
          rect.height,
        ),
      );
    }

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement === viewportRef.current);
      // The viewport size changes, so the old offset may be out of range.
      setZoom(INITIAL_ZOOM);
    }

    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Mouse drag and touch (one finger pans when zoomed, two fingers pinch).
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    // Presses on the viewer's own buttons must not start a pan: capturing the
    // pointer here would redirect the click away from the button.
    if ((event.target as Element).closest(".stage-controls")) {
      return;
    }
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointersRef.current;
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const next = { x: event.clientX, y: event.clientY };
    const others = [...pointers.entries()].filter(
      ([id]) => id !== event.pointerId,
    );
    pointers.set(event.pointerId, next);

    if (others.length >= 1) {
      // Pinch: scale by the change in finger distance around their midpoint.
      const other = others[0][1];
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before < 1) {
        return;
      }
      const mid = {
        x: (next.x + other.x) / 2 - rect.left,
        y: (next.y + other.y) / 2 - rect.top,
      };
      const shift = {
        x: (next.x - previous.x) / 2,
        y: (next.y - previous.y) / 2,
      };
      setZoom((current) => {
        const zoomedIn = zoomAt(current, after / before, mid.x, mid.y, rect.width, rect.height);
        return clampZoom(
          { ...zoomedIn, x: zoomedIn.x + shift.x, y: zoomedIn.y + shift.y },
          rect.width,
          rect.height,
        );
      });
      return;
    }

    setZoom((current) =>
      current.scale === MIN_ZOOM
        ? current
        : clampZoom(
            {
              ...current,
              x: current.x + next.x - previous.x,
              y: current.y + next.y - previous.y,
            },
            rect.width,
            rect.height,
          ),
    );
  }

  function endPointer(event: ReactPointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
  }

  async function toggleFullscreen() {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (maximized) {
      setMaximized(false);
      setZoom(INITIAL_ZOOM);
      return;
    }
    // iPhone Safari only allows fullscreen on <video>, and any browser may
    // refuse the request, so fall back to a CSS-maximized view that fills the
    // window instead of doing nothing.
    if (typeof viewport.requestFullscreen === "function") {
      try {
        await viewport.requestFullscreen();
        return;
      } catch {
        // Refused: use the maximized view below.
      }
    }
    setMaximized(true);
    setZoom(INITIAL_ZOOM);
  }

  const zoomed = zoom.scale > MIN_ZOOM;
  const expanded = fullscreen || maximized;

  return (
    <div
      className={`zoom-viewport${zoomed ? " zoomed" : ""}${maximized ? " maximized" : ""}`}
      onDoubleClick={() => setZoom(INITIAL_ZOOM)}
      onPointerCancel={endPointer}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      ref={viewportRef}
    >
      <video
        autoPlay
        muted
        playsInline
        ref={videoRef}
        style={{
          transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
        }}
      />
      <div className="stage-controls">
        {zoomed ? (
          <button
            aria-label="Reset zoom"
            onClick={() => setZoom(INITIAL_ZOOM)}
            title="Reset zoom (double-click)"
            type="button"
          >
            {Math.round(zoom.scale * 100)}%
          </button>
        ) : null}
        <button
          aria-label={expanded ? "Exit full screen" : "Maximize screen share"}
          onClick={toggleFullscreen}
          title={expanded ? "Exit full screen" : "Maximize"}
          type="button"
        >
          {expanded ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
    </div>
  );
}

function decodeMessage(payload: Uint8Array): string | null {
  try {
    const decoded = new TextDecoder().decode(payload).trim();
    return decoded.length > 0 && decoded.length <= 500 ? decoded : null;
  } catch {
    return null;
  }
}

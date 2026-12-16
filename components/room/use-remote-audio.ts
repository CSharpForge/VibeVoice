"use client";

import { type RemoteTrack, Track } from "livekit-client";
import { useRef, useState } from "react";

import {
  closeSpeakerAudio,
  createSpeakerOutput,
  type SpeakerOutput,
} from "../../lib/speaker-audio";

// Everything this listener hears from the room: one <audio> element per remote
// track inside a sink <div>, each voice routed through Web Audio so it can go
// past 100 %, plus deafen, per-person volume and the shared screen's sound.
// All of it is local to this browser; nothing here is sent to anyone.
//
// The returned functions read only refs, so a room's event handlers can keep
// the ones from the render that bound them.
export function useRemoteAudio() {
  // Remote audio is attached from RoomEvent.TrackSubscribed, which LiveKit
  // fires for already-published tracks while room.connect() is still pending,
  // so the sink must exist in every view of the room page (BUG-1 in SPEC.md).
  const sinkRef = useRef<HTMLDivElement | null>(null);
  const outputsRef = useRef(new Map<HTMLMediaElement, SpeakerOutput>());
  // LiveKit detaches a track's elements itself before TrackUnsubscribed fires,
  // so track.detach() returns nothing by then: remember ours to remove them.
  const attachedRef = useRef(new Map<RemoteTrack, HTMLMediaElement>());
  // Local-only level for each person's voice, in percent (100 = normal).
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const volumesRef = useRef<Record<string, number>>({});
  // Deafened = we stop hearing others. Independent of the mic.
  const [deafened, setDeafened] = useState(false);
  const deafenedRef = useRef(false);
  // Mutes only the shared screen's sound; voices keep playing. The sharer
  // keeps sending it for everyone else.
  const [streamMuted, setStreamMuted] = useState(false);
  const streamMutedRef = useRef(false);
  const [streamHasAudio, setStreamHasAudio] = useState(false);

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

  function applyMuteToAll() {
    sinkRef.current?.querySelectorAll("audio").forEach((element) => applyMute(element));
  }

  // For RoomEvent.TrackSubscribed.
  function attach(
    track: RemoteTrack,
    source: Track.Source,
    participantIdentity: string,
  ) {
    const sink = sinkRef.current;
    if (track.kind !== Track.Kind.Audio || !sink) {
      return;
    }
    const element = track.attach();
    element.dataset.participant = participantIdentity;
    element.dataset.source = source;
    if (source !== Track.Source.ScreenShareAudio) {
      outputsRef.current.set(element, createSpeakerOutput(element, track.mediaStreamTrack));
    }
    // LiveKit resets muted on attach; honour the current mute state.
    applyMute(element);
    if (source === Track.Source.ScreenShareAudio) {
      setStreamHasAudio(true);
    }
    sink.appendChild(element);
    attachedRef.current.set(track, element);
  }

  // For RoomEvent.TrackUnsubscribed (any kind of track).
  function detach(track: RemoteTrack, source: Track.Source) {
    const detached = track.detach();
    detached.forEach((element) => element.remove());
    const attached = attachedRef.current.get(track);
    attached?.remove();
    attachedRef.current.delete(track);
    [...detached, attached].forEach((element) => {
      if (element) {
        outputsRef.current.get(element)?.dispose();
        outputsRef.current.delete(element);
      }
    });
    if (source === Track.Source.ScreenShareAudio) {
      setStreamHasAudio(false);
    }
  }

  function setVolume(identity: string, percent: number) {
    volumesRef.current = { ...volumesRef.current, [identity]: percent };
    setVolumes(volumesRef.current);
    applyMuteToAll();
  }

  // Silences every remote audio element, including ones attached later.
  function toggleDeafen() {
    const next = !deafenedRef.current;
    deafenedRef.current = next;
    setDeafened(next);
    applyMuteToAll();
  }

  // Independent of deafen: undeafening never revives a muted stream.
  function toggleStreamMute() {
    const next = !streamMutedRef.current;
    streamMutedRef.current = next;
    setStreamMuted(next);
    applyMuteToAll();
  }

  // The share went away with a dropped connection.
  function forgetStreamAudio() {
    setStreamHasAudio(false);
  }

  // Back to how it was before joining; the next join makes a new audio context.
  function reset() {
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

  return {
    sinkRef,
    volumes,
    deafened,
    isDeafened: () => deafenedRef.current,
    streamMuted,
    streamHasAudio,
    attach,
    detach,
    setVolume,
    toggleDeafen,
    toggleStreamMute,
    forgetStreamAudio,
    reset,
  };
}

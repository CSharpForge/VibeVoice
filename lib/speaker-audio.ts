// Per-speaker playback with an adjustable level (0 to 200 %).
//
// An <audio> element cannot go louder than 100 %, so each remote voice is taken
// into Web Audio instead: MediaStream -> GainNode -> speakers. Routing the
// *element* through Web Audio does not work for live streams in Chrome (it
// outputs silence), so the stream goes in directly and the element stays
// attached, muted, only to keep the remote audio flowing. Browsers without
// Web Audio fall back to the element itself (mute and up to 100 %).

export type SpeakerOutput = {
  // 0 silences, 1 is the speaker's normal level, 2 is double.
  setGain(gain: number): void;
  dispose(): void;
};

let context: AudioContext | null = null;
// The speaker chosen in the device menu ("" = system default). Kept for the
// whole tab, so a new audio context after leaving and joining uses it too.
let speakerId = "";
const listeners = new Set<(running: boolean) => void>();

function notify() {
  const running = context?.state === "running";
  listeners.forEach((listener) => listener(running));
}

function getContext(): AudioContext | null {
  if (typeof AudioContext === "undefined") {
    return null;
  }
  if (!context) {
    context = new AudioContext();
    context.addEventListener("statechange", notify);
    if (speakerId) {
      applySpeaker(context);
    }
  }
  return context;
}

type SinkableContext = AudioContext & { setSinkId(id: string): Promise<void> };

function applySpeaker(ctx: AudioContext) {
  if ("setSinkId" in ctx) {
    void (ctx as SinkableContext).setSinkId(speakerId).catch(() => undefined);
  }
}

// Whether voices can be moved to another speaker: they play through the
// audio context, so it needs AudioContext.setSinkId (Chrome and Edge); the
// screen share's sound plays from its element, which needs the element's.
export function canChooseSpeaker() {
  return (
    typeof AudioContext !== "undefined" &&
    "setSinkId" in AudioContext.prototype &&
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype
  );
}

// Sends every voice to this output device ("" for the system default; an
// audio context refuses the id "default").
export function setSpeakerDevice(deviceId: string) {
  speakerId = deviceId === "default" ? "" : deviceId;
  if (context) {
    applySpeaker(context);
  }
}

// Call from a user gesture (joining, tapping "enable audio"): browsers only
// let audio start after one, and rejoining on reload has none.
export function resumeSpeakerAudio() {
  const ctx = getContext();
  if (ctx && ctx.state !== "running") {
    void ctx.resume().catch(() => undefined);
  }
}

// Tells the caller whether playback is currently allowed, so it can offer a
// "Tap to enable audio" button when it is not.
export function onSpeakerAudioState(listener: (running: boolean) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Releases the audio context when the call ends; the next join makes a new one.
export function closeSpeakerAudio() {
  const ctx = context;
  context = null;
  if (ctx) {
    ctx.removeEventListener("statechange", notify);
    void ctx.close().catch(() => undefined);
  }
}

export function createSpeakerOutput(
  element: HTMLMediaElement,
  track: MediaStreamTrack | undefined,
): SpeakerOutput {
  const ctx = track ? getContext() : null;
  if (!ctx || !track) {
    return {
      setGain(gain) {
        element.muted = gain === 0;
        element.volume = Math.min(1, gain);
      },
      dispose() {},
    };
  }

  // The element must stay silent or every voice plays twice (an echo). LiveKit's
  // startAudio() sets muted = false on every element, so muted alone is not
  // enough; it never touches volume, so volume 0 keeps the element silent.
  element.muted = true;
  element.volume = 0;
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const gainNode = ctx.createGain();
  source.connect(gainNode);
  gainNode.connect(ctx.destination);
  notify();
  return {
    setGain(gain) {
      gainNode.gain.value = gain;
    },
    dispose() {
      source.disconnect();
      gainNode.disconnect();
    },
  };
}

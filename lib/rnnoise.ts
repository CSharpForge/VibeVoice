import type { AudioProcessorOptions, Track, TrackProcessor } from "livekit-client";

// RNNoise (xiph.org) noise suppression via @sapphi-red/web-noise-suppressor.
// It runs entirely in the browser, in an AudioWorklet, so no audio leaves the
// device before it is sent to the room. The worklet and WASM files are copied
// to /public/rnnoise by scripts/copy-rnnoise.mjs (predev / prebuild).
const BASE = "/rnnoise";

// RNNoise only works at 48 kHz.
const SAMPLE_RATE = 48_000;

type Library = typeof import("@sapphi-red/web-noise-suppressor");

let loading: Promise<{ lib: Library; wasm: ArrayBuffer }> | null = null;

// The package extends AudioWorkletNode at import time, so it can only be
// loaded in the browser, and the WASM is fetched once and reused.
function load() {
  loading ??= (async () => {
    const lib = await import("@sapphi-red/web-noise-suppressor");
    const wasm = await lib.loadRnnoise({
      url: `${BASE}/rnnoise.wasm`,
      simdUrl: `${BASE}/rnnoise_simd.wasm`,
    });
    return { lib, wasm };
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

export function createRnnoiseProcessor(): TrackProcessor<
  Track.Kind.Audio,
  AudioProcessorOptions
> {
  let context: AudioContext | null = null;
  let node: { destroy(): void } | null = null;

  async function stop() {
    node?.destroy();
    node = null;
    // Closing the context also disconnects every node in the graph.
    await context?.close().catch(() => undefined);
    context = null;
    processor.processedTrack = undefined;
  }

  async function start(track: MediaStreamTrack) {
    const { lib, wasm } = await load();
    context = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      // Not awaited: before the first user gesture the browser leaves this
      // pending, and joining must not wait on it.
      void context.resume().catch(() => undefined);
      await context.audioWorklet.addModule(`${BASE}/rnnoiseWorklet.js`);
      const worklet = new lib.RnnoiseWorkletNode(context, {
        maxChannels: 1,
        wasmBinary: wasm,
      });
      node = worklet;
      const destination = context.createMediaStreamDestination();
      context
        .createMediaStreamSource(new MediaStream([track]))
        .connect(worklet);
      worklet.connect(destination);
      processor.processedTrack = destination.stream.getAudioTracks()[0];
    } catch (error) {
      await stop();
      throw error;
    }
  }

  const processor: TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> = {
    name: "rnnoise",
    init: ({ track }) => start(track),
    restart: async ({ track }) => {
      await stop();
      await start(track);
    },
    destroy: stop,
  };
  return processor;
}

// Copies the RNNoise AudioWorklet and WASM binaries from the npm package into
// public/rnnoise so the browser can load them from this app's own origin.
// Runs before `next dev` and `next build` (see package.json).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/@sapphi-red/web-noise-suppressor/dist");
const to = join(root, "public/rnnoise");

mkdirSync(to, { recursive: true });
for (const [source, target] of [
  ["rnnoise/workletProcessor.js", "rnnoiseWorklet.js"],
  ["rnnoise.wasm", "rnnoise.wasm"],
  ["rnnoise_simd.wasm", "rnnoise_simd.wasm"],
]) {
  copyFileSync(join(from, source), join(to, target));
}

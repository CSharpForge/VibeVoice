import {
  DisconnectReason,
  type ReconnectContext,
  type ReconnectPolicy,
} from "livekit-client";

// How long someone stays in the room after their connection (or the server's)
// drops. Within this window the page keeps retrying; after it, they are out.
export const RECONNECT_WINDOW_MS = 10 * 60 * 1000;

// Our own server answers quickly once it is back, so retries never wait long.
const MAX_RETRY_DELAY_MS = 5000;

// Delay before retry number `retryCount` (0 = first), or null once the window
// since the drop is used up. The first two retries are immediate-ish, later
// ones back off to a few seconds with jitter so a room full of people coming
// back after a server restart does not reconnect in lockstep.
export function nextRetryDelayMs(
  retryCount: number,
  elapsedMs: number,
  windowMs = RECONNECT_WINDOW_MS,
): number | null {
  const remaining = windowMs - elapsedMs;
  if (remaining <= 0) {
    return null;
  }
  const backoff = Math.min(300 * retryCount * retryCount, MAX_RETRY_DELAY_MS);
  const jitter = retryCount > 1 ? Math.random() * 1000 : 0;
  return Math.min(backoff + jitter, remaining);
}

// When a drop begins; read in event handlers, never during render.
export function outageStartedAt(): number {
  return Date.now();
}

// The same, for a drop that began at `startedAt` (epoch ms).
export function retryDelaySince(
  retryCount: number,
  startedAt: number,
  now = Date.now(),
): number | null {
  return nextRetryDelayMs(retryCount, now - startedAt);
}

// LiveKit's reconnect policy (RoomOptions.reconnectPolicy): its default gives
// up after 10 attempts (about half a minute); this one keeps going for the
// whole window.
export class ReconnectWindowPolicy implements ReconnectPolicy {
  constructor(private readonly windowMs = RECONNECT_WINDOW_MS) {}

  nextRetryDelayInMs(context: ReconnectContext): number | null {
    return nextRetryDelayMs(context.retryCount, context.elapsedMs, this.windowMs);
  }
}

// Disconnects that are deliberate (we left, or the room or person was removed
// on purpose) or that a retry cannot fix. Anything else is a lost connection.
const FINAL_REASONS = new Set<DisconnectReason>([
  DisconnectReason.CLIENT_INITIATED,
  DisconnectReason.DUPLICATE_IDENTITY,
  DisconnectReason.PARTICIPANT_REMOVED,
  DisconnectReason.ROOM_DELETED,
]);

export function isLostConnection(reason?: DisconnectReason): boolean {
  return reason === undefined || !FINAL_REASONS.has(reason);
}

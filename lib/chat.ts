// Chat travels as LiveKit data packets on this topic and is never stored.
export const CHAT_TOPIC = "chat";

// Longest message accepted, in characters (the input's maxLength, too).
export const MAX_CHAT_LENGTH = 500;

// Chat history lives only in memory. It is capped so that someone flooding a
// room with messages cannot make everyone else's tab slow down or run out of
// memory: past the cap, the oldest messages drop off.
export const MAX_CHAT_MESSAGES = 200;

export function appendChatMessage<T>(
  history: readonly T[],
  message: T,
  max = MAX_CHAT_MESSAGES,
): T[] {
  const next = [...history, message];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function encodeChatMessage(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

// The text of an incoming chat packet, or null for one that is empty or too
// long (anyone in the room can send any bytes, not only through our input).
export function decodeChatMessage(payload: Uint8Array): string | null {
  try {
    const decoded = new TextDecoder().decode(payload).trim();
    return decoded.length > 0 && decoded.length <= MAX_CHAT_LENGTH ? decoded : null;
  } catch {
    return null;
  }
}

// How fast one person may send chat: a burst of CHAT_BURST messages, then one
// more every CHAT_REFILL_MS. Each browser applies it to every sender (itself
// included), so one person cannot push everyone else's messages out of the
// 200-message history in a few seconds. Nothing is enforced on a server: a
// sender who skips it only floods their own tab.
export const CHAT_BURST = 5;
export const CHAT_REFILL_MS = 1000;

export type ChatRateLimiter = {
  // True if `sender` may send a message at `now` (and counts it).
  allow(sender: string, now?: number): boolean;
  reset(): void;
};

export function createChatRateLimiter(
  burst = CHAT_BURST,
  refillMs = CHAT_REFILL_MS,
): ChatRateLimiter {
  const buckets = new Map<string, { tokens: number; at: number }>();
  return {
    allow(sender, now = Date.now()) {
      const bucket = buckets.get(sender) ?? { tokens: burst, at: now };
      const refilled = Math.min(
        burst,
        bucket.tokens + Math.max(0, now - bucket.at) / refillMs,
      );
      if (refilled < 1) {
        buckets.set(sender, { tokens: refilled, at: now });
        return false;
      }
      buckets.set(sender, { tokens: refilled - 1, at: now });
      return true;
    },
    reset() {
      buckets.clear();
    },
  };
}

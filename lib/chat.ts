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

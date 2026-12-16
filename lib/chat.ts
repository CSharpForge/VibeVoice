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

// Remembers, for this browser tab only, that we are in a room, so a refresh can
// put the person straight back in. sessionStorage is cleared when the tab is
// closed and is never sent anywhere; leaving the room deliberately erases it.
export type SavedSession = {
  roomKey: string;
  displayName: string;
  // Joined without a microphone, so a refresh does not ask for one again.
  listenOnly?: boolean;
  // Joined from the host link, so a refresh keeps the host controls.
  hostKey?: string;
  // The last LiveKit token, so a refresh comes back as the same person
  // (needed to get back into a room the host has locked).
  token?: string;
};

const keyFor = (roomId: string) => `natuvella:session:${roomId}`;

export function saveSession(roomId: string, session: SavedSession) {
  try {
    window.sessionStorage.setItem(keyFor(roomId), JSON.stringify(session));
  } catch {
    // Storage unavailable (private mode, blocked): a refresh just shows the form.
  }
}

export function loadSession(roomId: string): SavedSession | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(roomId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    return typeof parsed.roomKey === "string" &&
      parsed.roomKey &&
      typeof parsed.displayName === "string" &&
      parsed.displayName
      ? {
          roomKey: parsed.roomKey,
          displayName: parsed.displayName,
          listenOnly: parsed.listenOnly === true,
          ...(typeof parsed.hostKey === "string" && parsed.hostKey
            ? { hostKey: parsed.hostKey }
            : {}),
          ...(typeof parsed.token === "string" && parsed.token
            ? { token: parsed.token }
            : {}),
        }
      : null;
  } catch {
    return null;
  }
}

export function clearSession(roomId: string) {
  try {
    window.sessionStorage.removeItem(keyFor(roomId));
  } catch {
    // Nothing to clear.
  }
}

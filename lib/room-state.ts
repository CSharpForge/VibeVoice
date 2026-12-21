// Shared by the server (lib/moderation.ts) and the room page.

// What the host has decided about a room, and who the host is. It lives in
// the LiveKit room's own metadata, in LiveKit's memory, and disappears with
// the room when the last person leaves: the app still stores nothing.
export type RoomState = {
  // No new people may join (people already in it, and anyone coming back
  // as the same person, still can).
  locked: boolean;
  // Identities the host removed. They may not rejoin with their old
  // identity, and while the room is locked, not at all.
  removed: string[];
  // Identity of the room's host: the first person to join, or whoever took
  // over after the host left (see lib/host.ts). null until someone claims it.
  host: string | null;
};

// Old entries drop off past this, so the metadata stays small.
export const MAX_REMOVED = 100;

export const EMPTY_ROOM_STATE: RoomState = { locked: false, removed: [], host: null };

export function parseRoomState(metadata: string | undefined): RoomState {
  try {
    const parsed = JSON.parse(metadata || "{}") as Partial<RoomState>;
    return {
      locked: parsed.locked === true,
      removed: Array.isArray(parsed.removed)
        ? parsed.removed.filter((item): item is string => typeof item === "string")
        : [],
      host:
        typeof parsed.host === "string" && parsed.host && parsed.host.length <= 200
          ? parsed.host
          : null,
    };
  } catch {
    return { ...EMPTY_ROOM_STATE };
  }
}

export function serializeRoomState(state: RoomState): string {
  return JSON.stringify({
    locked: state.locked,
    removed: state.removed.slice(-MAX_REMOVED),
    host: state.host,
  });
}

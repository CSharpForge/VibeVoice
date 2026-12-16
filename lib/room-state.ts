// Shared by the server (lib/moderation.ts) and the room page.

// What the host has decided about a room. It lives in the LiveKit room's own
// metadata, in LiveKit's memory, and disappears with the room when the last
// person leaves: the app still stores nothing.
export type RoomState = {
  // No new people may join (the host and people already in it still can).
  locked: boolean;
  // Identities the host removed. They may not rejoin with their old
  // identity, and while the room is locked, not at all.
  removed: string[];
};

// Old entries drop off past this, so the metadata stays small.
export const MAX_REMOVED = 100;

export function parseRoomState(metadata: string | undefined): RoomState {
  try {
    const parsed = JSON.parse(metadata || "{}") as Partial<RoomState>;
    return {
      locked: parsed.locked === true,
      removed: Array.isArray(parsed.removed)
        ? parsed.removed.filter((item): item is string => typeof item === "string")
        : [],
    };
  } catch {
    return { locked: false, removed: [] };
  }
}

export function serializeRoomState(state: RoomState): string {
  return JSON.stringify({
    locked: state.locked,
    removed: state.removed.slice(-MAX_REMOVED),
  });
}

// The host's own marker on a participant (see lib/livekit.ts).
export const HOST_ATTRIBUTE = "host";

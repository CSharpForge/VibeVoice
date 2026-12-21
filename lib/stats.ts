import type { RoomServiceClient } from "livekit-server-sdk";

// How many rooms are open and how many people are in them, right now.
// Counted from LiveKit's own list of rooms, which lives in LiveKit's memory;
// nothing is stored. Only rooms this app made (named `room_…`, see
// lib/rooms.ts) with at least one person in them count.
export type LiveStats = { rooms: number; people: number };

export async function readLiveStats(service: RoomServiceClient): Promise<LiveStats> {
  const rooms = await service.listRooms();
  let open = 0;
  let people = 0;
  for (const room of rooms) {
    const inRoom = room.numParticipants ?? 0;
    if (room.name.startsWith("room_") && inRoom > 0) {
      open += 1;
      people += inRoom;
    }
  }
  return { rooms: open, people };
}

// Every visitor's home page asks every few seconds, so the answer is shared
// for `maxAgeMs` and concurrent requests wait on the same LiveKit call.
export function cachedLoader<T>(
  load: () => Promise<T>,
  maxAgeMs: number,
  now: () => number = () => Date.now(),
): () => Promise<T> {
  let cached: { value: T; at: number } | null = null;
  let pending: Promise<T> | null = null;

  return () => {
    if (cached && now() - cached.at < maxAgeMs) {
      return Promise.resolve(cached.value);
    }
    if (!pending) {
      pending = load()
        .then((value) => {
          cached = { value, at: now() };
          return value;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}

// The home page's live line, e.g. "2 rooms · 5 people live now".
export function describeLiveStats(stats: LiveStats): string {
  if (stats.rooms === 0) {
    return "No rooms open right now";
  }
  const rooms = `${stats.rooms} ${stats.rooms === 1 ? "room" : "rooms"}`;
  const people = `${stats.people} ${stats.people === 1 ? "person" : "people"}`;
  return `${rooms} · ${people} live now`;
}

export function isLiveStats(value: unknown): value is LiveStats {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { rooms, people } = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(rooms) &&
    Number.isSafeInteger(people) &&
    (rooms as number) >= 0 &&
    (people as number) >= (rooms as number)
  );
}

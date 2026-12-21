// Who is the room's host. Shared by the server (app/api/moderate) and the
// room page, so both pick the same person.
//
// The first person to join a room becomes its host. When the host leaves,
// the person who has been in the room the longest takes over. The host is
// recorded in the room's metadata (lib/room-state.ts), so someone who
// reloads the page comes back as the same person and stays host.

import type { RoomState } from "./room-state";

export type PresentParticipant = {
  identity: string;
  // When they joined, in whole seconds as LiveKit reports it to both the
  // server and the browser. Ties go to the smaller identity.
  joinedAtSeconds: number;
};

// How long the others wait before taking over from a host who disappeared,
// so a host who reloads the page (and comes straight back as the same
// person) keeps the role.
export const HOST_HANDOVER_DELAY_MS = 10_000;

// The person who has been in the room the longest, or null if it is empty.
export function longestPresent(present: PresentParticipant[]): string | null {
  let first: PresentParticipant | null = null;
  for (const participant of present) {
    if (
      !first ||
      participant.joinedAtSeconds < first.joinedAtSeconds ||
      (participant.joinedAtSeconds === first.joinedAtSeconds &&
        participant.identity < first.identity)
    ) {
      first = participant;
    }
  }
  return first?.identity ?? null;
}

// Whether `identity` may become host now: the recorded host is not in the
// room, and they have been in it the longest.
export function mayClaimHost(
  state: RoomState,
  present: PresentParticipant[],
  identity: string,
): boolean {
  if (state.host && present.some((participant) => participant.identity === state.host)) {
    return false;
  }
  return longestPresent(present) === identity;
}

// For the room page: null when there is nothing to do, otherwise how long to
// wait before asking the server to make us host. No wait when the room never
// had a host (we are the first to join) or we are alone in it.
export function hostClaimDelay(
  state: RoomState,
  present: PresentParticipant[],
  identity: string,
): number | null {
  if (!mayClaimHost(state, present, identity)) {
    return null;
  }
  return state.host === null || present.length === 1 ? 0 : HOST_HANDOVER_DELAY_MS;
}

// One screen share per room at a time. Shared by the server
// (app/api/screen-share) and the room page; nothing here imports LiveKit.

// A participant's live (unmuted) screen-share tracks: the video and, when the
// share has sound, its audio. Muted tracks are left out by the caller.
export type ShareParticipant = {
  identity: string;
  shareTrackSids: string[];
};

export type ShareDecision =
  // The caller's own share is not live (stopped, or already replaced by
  // someone else's): nothing to do.
  | { keep: false; stop: [] }
  // The caller's share stays; every other live share track stops.
  | { keep: true; stop: { identity: string; trackSid: string }[] };

// The person who just started sharing keeps their share and everyone else's
// stops. Requests for one room run one at a time (see runInRoomQueue), so if
// two people start at the same moment, whoever's request is handled first
// wins and the second finds its own share already stopped.
export function decideScreenShare(
  participants: ShareParticipant[],
  callerIdentity: string,
): ShareDecision {
  const caller = participants.find((p) => p.identity === callerIdentity);
  if (!caller || caller.shareTrackSids.length === 0) {
    return { keep: false, stop: [] };
  }
  return {
    keep: true,
    stop: participants
      .filter((p) => p.identity !== callerIdentity)
      .flatMap((p) =>
        p.shareTrackSids.map((trackSid) => ({ identity: p.identity, trackSid })),
      ),
  };
}

// Runs tasks for the same key one after another (in this server process),
// so two people claiming the screen at once cannot stop each other's share.
const queues = new Map<string, Promise<unknown>>();

export function runInRoomQueue<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) {
      queues.delete(key);
    }
  });
  return run;
}

// The stage shows the newest live share. Shares are kept in the order they
// started, so when one stops (or the server stops it for a newer one) the
// stage falls back to whatever is still live instead of going blank, even if
// the old share's "stopped" event arrives after the new one's "started".
export class ShareStage<T> {
  private readonly shares: T[] = [];

  // A share started (or was unmuted): it becomes the newest.
  add(track: T) {
    this.remove(track);
    this.shares.push(track);
  }

  remove(track: T) {
    const index = this.shares.indexOf(track);
    if (index !== -1) {
      this.shares.splice(index, 1);
    }
  }

  clear() {
    this.shares.length = 0;
  }

  current(): T | null {
    return this.shares.at(-1) ?? null;
  }
}

import type { RoomServiceClient } from "livekit-server-sdk";
import { describe, expect, it, vi } from "vitest";

import { cachedLoader, describeLiveStats, isLiveStats, readLiveStats } from "./stats";

function serviceWith(rooms: { name: string; numParticipants?: number }[]) {
  return { listRooms: vi.fn().mockResolvedValue(rooms) } as unknown as RoomServiceClient;
}

describe("readLiveStats", () => {
  it("counts this app's rooms that have people in them", async () => {
    const stats = await readLiveStats(
      serviceWith([
        { name: "room_a", numParticipants: 3 },
        { name: "room_b", numParticipants: 1 },
        { name: "room_empty", numParticipants: 0 },
        { name: "room_unknown" },
        { name: "someone-elses-room", numParticipants: 4 },
      ]),
    );
    expect(stats).toEqual({ rooms: 2, people: 4 });
  });

  it("is zero when LiveKit has no rooms", async () => {
    expect(await readLiveStats(serviceWith([]))).toEqual({ rooms: 0, people: 0 });
  });
});

describe("cachedLoader", () => {
  it("shares one answer for maxAgeMs, then asks again", async () => {
    let time = 0;
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const get = cachedLoader(load, 5_000, () => time);

    expect(await get()).toBe(1);
    time = 4_999;
    expect(await get()).toBe(1);
    time = 5_000;
    expect(await get()).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("makes one call for requests that arrive together", async () => {
    const load = vi.fn().mockResolvedValue(7);
    const get = cachedLoader(load, 5_000, () => 0);

    expect(await Promise.all([get(), get(), get()])).toEqual([7, 7, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failure", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(3);
    const get = cachedLoader(load, 5_000, () => 0);

    await expect(get()).rejects.toThrow("down");
    expect(await get()).toBe(3);
  });
});

describe("describeLiveStats", () => {
  it("says when nobody is in a room", () => {
    expect(describeLiveStats({ rooms: 0, people: 0 })).toBe("No rooms open right now");
  });

  it("uses singular and plural forms", () => {
    expect(describeLiveStats({ rooms: 1, people: 1 })).toBe("1 room · 1 person live now");
    expect(describeLiveStats({ rooms: 2, people: 5 })).toBe("2 rooms · 5 people live now");
  });
});

describe("isLiveStats", () => {
  it("accepts counts and rejects anything else", () => {
    expect(isLiveStats({ rooms: 2, people: 5 })).toBe(true);
    expect(isLiveStats({ rooms: 0, people: 0 })).toBe(true);
    expect(isLiveStats({ rooms: -1, people: 0 })).toBe(false);
    expect(isLiveStats({ rooms: 2, people: 1 })).toBe(false);
    expect(isLiveStats({ rooms: "2", people: 5 })).toBe(false);
    expect(isLiveStats({ roomId: "x", roomKey: "y" })).toBe(false);
    expect(isLiveStats(null)).toBe(false);
  });
});

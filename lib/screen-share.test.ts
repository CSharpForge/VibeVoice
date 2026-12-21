import { describe, expect, it } from "vitest";

import { decideScreenShare, runInRoomQueue, ShareStage } from "./screen-share";

describe("decideScreenShare", () => {
  it("keeps the caller's share and stops everyone else's, sound included", () => {
    expect(
      decideScreenShare(
        [
          { identity: "ada", shareTrackSids: ["TR_ada_video", "TR_ada_sound"] },
          { identity: "bob", shareTrackSids: ["TR_bob_video"] },
          { identity: "cy", shareTrackSids: [] },
        ],
        "bob",
      ),
    ).toEqual({
      keep: true,
      stop: [
        { identity: "ada", trackSid: "TR_ada_video" },
        { identity: "ada", trackSid: "TR_ada_sound" },
      ],
    });
  });

  it("does nothing when the caller's own share is no longer live", () => {
    const participants = [
      { identity: "ada", shareTrackSids: ["TR_ada_video"] },
      { identity: "bob", shareTrackSids: [] },
    ];
    expect(decideScreenShare(participants, "bob")).toEqual({ keep: false, stop: [] });
    expect(decideScreenShare(participants, "gone")).toEqual({ keep: false, stop: [] });
  });
});

describe("runInRoomQueue", () => {
  it("runs one room's tasks one at a time, in order, even after a failure", async () => {
    const log: string[] = [];
    let release!: () => void;
    const first = runInRoomQueue("room", async () => {
      log.push("first start");
      await new Promise<void>((resolve) => (release = resolve));
      log.push("first end");
      throw new Error("boom");
    });
    const second = runInRoomQueue("room", async () => {
      log.push("second");
      return 2;
    });
    const other = runInRoomQueue("other room", async () => {
      log.push("other room");
    });

    await other;
    expect(log).toEqual(["first start", "other room"]);
    release();
    await expect(first).rejects.toThrow("boom");
    await expect(second).resolves.toBe(2);
    expect(log).toEqual(["first start", "other room", "first end", "second"]);
  });
});

describe("ShareStage", () => {
  it("shows the newest share and falls back when it stops", () => {
    const stage = new ShareStage<string>();
    expect(stage.current()).toBeNull();
    stage.add("ada");
    stage.add("bob");
    expect(stage.current()).toBe("bob");
    stage.remove("bob");
    expect(stage.current()).toBe("ada");
  });

  it("stays on the new share when the old one's stop arrives late", () => {
    const stage = new ShareStage<string>();
    stage.add("ada");
    stage.add("bob");
    stage.remove("ada");
    expect(stage.current()).toBe("bob");
    stage.add("ada");
    expect(stage.current()).toBe("ada");
    stage.clear();
    expect(stage.current()).toBeNull();
  });
});

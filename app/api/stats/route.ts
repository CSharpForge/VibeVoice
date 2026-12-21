import { NextResponse } from "next/server";

import { getAppConfig } from "@/lib/config";
import { createRoomService } from "@/lib/moderation";
import { cachedLoader, readLiveStats, type LiveStats } from "@/lib/stats";

// LiveKit is asked at most once every 5 seconds, however many people have
// the home page open.
const STATS_MAX_AGE_MS = 5_000;

let load: (() => Promise<LiveStats>) | null = null;

export async function GET() {
  try {
    load ??= cachedLoader(
      () => readLiveStats(createRoomService(getAppConfig())),
      STATS_MAX_AGE_MS,
    );
    return NextResponse.json(await load(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("stats failed:", error);
    return NextResponse.json(
      { error: "Live counts are unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

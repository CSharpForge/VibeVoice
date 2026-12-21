import { NextResponse } from "next/server";

import { createRoom } from "@/lib/rooms";

export async function POST() {
  try {
    return NextResponse.json(createRoom(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("rooms failed:", error);
    return NextResponse.json(
      { error: "Room creation failed." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

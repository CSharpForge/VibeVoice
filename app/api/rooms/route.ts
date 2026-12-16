import { NextResponse } from "next/server";

import { createRoom } from "@/lib/rooms";

export async function POST() {
  return NextResponse.json(createRoom(), {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

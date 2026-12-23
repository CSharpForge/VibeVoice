import { NextResponse } from "next/server";

import { contentPolicy } from "@/lib/content-policy";

// No matcher: every answer carries the policy, error pages included.
export function proxy() {
  const response = NextResponse.next();
  response.headers.set(
    "Content-Security-Policy",
    contentPolicy(process.env.LIVEKIT_URL, process.env.NODE_ENV === "development"),
  );
  return response;
}

import type { Metadata } from "next";

import { RoomShell } from "@/components/room-shell";

// Rooms are private and short-lived: keep them out of search results and link previews.
export const metadata: Metadata = {
  title: "Private room",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

type PageProps = {
  params: Promise<{ roomId: string }>;
};

// The room key lives in the URL fragment (#key=...), which browsers never send
// to the server, so it is read client-side in RoomShell.
export default async function RoomPage({ params }: PageProps) {
  const { roomId } = await params;
  return <RoomShell roomId={roomId} />;
}

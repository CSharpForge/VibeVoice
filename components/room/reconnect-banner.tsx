"use client";

import { useEffect, useState } from "react";

// Counts down the time left before a lost connection means leaving the room.
export function ReconnectBanner({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  return (
    <p className="reconnect-banner" role="status">
      <span className="reconnect-spinner" aria-hidden="true" />
      Connection lost. Reconnecting… you stay in the room for {minutes}:{seconds}
    </p>
  );
}

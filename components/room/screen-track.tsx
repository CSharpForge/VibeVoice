"use client";

import { Maximize, Minimize, Volume2, VolumeX } from "lucide-react";
import type { LocalTrack, RemoteTrack } from "livekit-client";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import {
  clampZoom,
  INITIAL_ZOOM,
  MIN_ZOOM,
  zoomAt,
  type ZoomState,
} from "../../lib/zoom";

// The shared screen on the stage: wheel/pinch zoom, drag to pan, a full-screen
// (or, where the browser refuses, maximized) view, and a mute for its sound.
export function ScreenTrack({
  track,
  hasAudio,
  audioMuted,
  onToggleAudio,
}: {
  track: LocalTrack | RemoteTrack;
  // The sound button only shows while the shared screen has sound.
  hasAudio: boolean;
  audioMuted: boolean;
  onToggleAudio: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const [zoom, setZoom] = useState<ZoomState>(INITIAL_ZOOM);
  const [fullscreen, setFullscreen] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return;
    }

    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  // Wheel zoom toward the cursor. Registered natively because React's onWheel
  // is passive and cannot stop the page from scrolling.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const rect = viewport!.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.002);
      setZoom((current) =>
        zoomAt(
          current,
          factor,
          event.clientX - rect.left,
          event.clientY - rect.top,
          rect.width,
          rect.height,
        ),
      );
    }

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement === viewportRef.current);
      // The viewport size changes, so the old offset may be out of range.
      setZoom(INITIAL_ZOOM);
    }

    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Mouse drag and touch (one finger pans when zoomed, two fingers pinch).
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    // Presses on the viewer's own buttons must not start a pan: capturing the
    // pointer here would redirect the click away from the button.
    if ((event.target as Element).closest(".stage-controls")) {
      return;
    }
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointersRef.current;
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const next = { x: event.clientX, y: event.clientY };
    const others = [...pointers.entries()].filter(
      ([id]) => id !== event.pointerId,
    );
    pointers.set(event.pointerId, next);

    if (others.length >= 1) {
      // Pinch: scale by the change in finger distance around their midpoint.
      const other = others[0][1];
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before < 1) {
        return;
      }
      const mid = {
        x: (next.x + other.x) / 2 - rect.left,
        y: (next.y + other.y) / 2 - rect.top,
      };
      const shift = {
        x: (next.x - previous.x) / 2,
        y: (next.y - previous.y) / 2,
      };
      setZoom((current) => {
        const zoomedIn = zoomAt(current, after / before, mid.x, mid.y, rect.width, rect.height);
        return clampZoom(
          { ...zoomedIn, x: zoomedIn.x + shift.x, y: zoomedIn.y + shift.y },
          rect.width,
          rect.height,
        );
      });
      return;
    }

    setZoom((current) =>
      current.scale === MIN_ZOOM
        ? current
        : clampZoom(
            {
              ...current,
              x: current.x + next.x - previous.x,
              y: current.y + next.y - previous.y,
            },
            rect.width,
            rect.height,
          ),
    );
  }

  function endPointer(event: ReactPointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
  }

  async function toggleFullscreen() {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (maximized) {
      setMaximized(false);
      setZoom(INITIAL_ZOOM);
      return;
    }
    // iPhone Safari only allows fullscreen on <video>, and any browser may
    // refuse the request, so fall back to a CSS-maximized view that fills the
    // window instead of doing nothing.
    if (typeof viewport.requestFullscreen === "function") {
      try {
        await viewport.requestFullscreen();
        return;
      } catch {
        // Refused: use the maximized view below.
      }
    }
    setMaximized(true);
    setZoom(INITIAL_ZOOM);
  }

  const zoomed = zoom.scale > MIN_ZOOM;
  const expanded = fullscreen || maximized;
  const audioLabel = audioMuted ? "Unmute stream sound" : "Mute stream sound";

  return (
    <div
      className={`zoom-viewport${zoomed ? " zoomed" : ""}${maximized ? " maximized" : ""}`}
      onDoubleClick={() => setZoom(INITIAL_ZOOM)}
      onPointerCancel={endPointer}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      ref={viewportRef}
    >
      <video
        autoPlay
        muted
        playsInline
        ref={videoRef}
        style={{
          transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
        }}
      />
      {/* Stays visible while the sound is off, so silence is never a riddle. */}
      <div className={hasAudio && audioMuted ? "stage-controls pinned" : "stage-controls"}>
        {zoomed ? (
          <button
            aria-label="Reset zoom"
            onClick={() => setZoom(INITIAL_ZOOM)}
            title="Reset zoom (double-click)"
            type="button"
          >
            {Math.round(zoom.scale * 100)}%
          </button>
        ) : null}
        {hasAudio ? (
          <button
            aria-label={audioLabel}
            className={audioMuted ? "off" : undefined}
            onClick={onToggleAudio}
            title={audioLabel}
            type="button"
          >
            {audioMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        ) : null}
        <button
          aria-label={expanded ? "Exit full screen" : "Maximize screen share"}
          onClick={toggleFullscreen}
          title={expanded ? "Exit full screen" : "Maximize"}
          type="button"
        >
          {expanded ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
    </div>
  );
}

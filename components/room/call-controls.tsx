import {
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Settings2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AudioSettings, type AudioSettingsProps } from "./audio-settings";

export type CallControlsProps = AudioSettingsProps & {
  muted: boolean;
  // False only when the browser is known to block the microphone.
  micAllowed: boolean;
  reconnecting: boolean;
  deafened: boolean;
  // Screen sharing is missing on iOS and most phone browsers.
  canShare: boolean;
  sharing: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
};

// Only what people reach for during a call. Everything else sits next to what
// it is about: invite and lock in the People list, the shared screen's sound on
// the screen, noise cancellation and devices in the settings menu.
export function CallControls(props: CallControlsProps) {
  const { muted, micAllowed, reconnecting, deafened, canShare, sharing } = props;
  const muteLabel = muted ? "Unmute microphone" : "Mute microphone";
  const deafenLabel = deafened
    ? "Undeafen (hear others)"
    : "Deafen (stop hearing others)";
  const shareLabel = sharing ? "Stop screen share" : "Start screen share";

  return (
    <div className="controls" role="group" aria-label="Call controls">
      <button
        aria-disabled={micAllowed ? undefined : true}
        aria-label={muteLabel}
        className={muted ? "icon-button off" : "icon-button"}
        disabled={reconnecting}
        onClick={props.onToggleMute}
        title={
          micAllowed ? muteLabel : "Microphone is off until you allow it in your browser"
        }
        type="button"
      >
        {muted ? <MicOff /> : <Mic />}
      </button>
      <button
        aria-label={deafenLabel}
        className={deafened ? "icon-button off" : "icon-button"}
        onClick={props.onToggleDeafen}
        title={deafenLabel}
        type="button"
      >
        {deafened ? <HeadphoneOff /> : <Headphones />}
      </button>
      {canShare ? (
        <button
          aria-label={shareLabel}
          className={sharing ? "icon-button active" : "icon-button"}
          disabled={reconnecting}
          onClick={props.onToggleScreenShare}
          title={shareLabel}
          type="button"
        >
          <MonitorUp />
        </button>
      ) : null}
      <SettingsButton
        canChooseSpeaker={props.canChooseSpeaker}
        micId={props.micId}
        noiseCancellation={props.noiseCancellation}
        onChooseMic={props.onChooseMic}
        onChooseSpeaker={props.onChooseSpeaker}
        onToggleNoiseCancellation={props.onToggleNoiseCancellation}
        speakerId={props.speakerId}
      />
      <button
        aria-label="Leave room"
        className="icon-button leave"
        onClick={props.onLeave}
        title="Leave room"
        type="button"
      >
        <PhoneOff />
      </button>
    </div>
  );
}

// The settings button and its menu, which closes on its own button, on Escape
// and on a press anywhere else.
function SettingsButton(props: AudioSettingsProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        return;
      }
      // The focused control is about to go away with the menu.
      if (menuRef.current?.contains(document.activeElement)) {
        buttonRef.current?.focus();
      }
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        aria-expanded={open}
        aria-label="Audio settings"
        className={open ? "icon-button active" : "icon-button"}
        onClick={() => setOpen((current) => !current)}
        ref={buttonRef}
        title="Audio settings: noise cancellation, microphone, speaker"
        type="button"
      >
        <Settings2 />
      </button>
      {open ? (
        <div
          aria-label="Audio settings"
          className="settings-menu"
          ref={menuRef}
          role="group"
        >
          <AudioSettings {...props} />
        </div>
      ) : null}
    </>
  );
}

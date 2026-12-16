import {
  AudioLines,
  Check,
  HeadphoneOff,
  Headphones,
  Link2,
  Lock,
  LockOpen,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Settings2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";

import { DeviceMenu } from "./device-menu";

export type CallControlsProps = {
  muted: boolean;
  // False only when the browser is known to block the microphone.
  micAllowed: boolean;
  reconnecting: boolean;
  deafened: boolean;
  // The stream-sound button only shows while a shared screen has sound.
  streamHasAudio: boolean;
  streamMuted: boolean;
  noiseCancellation: boolean;
  // Screen sharing is missing on iOS and most phone browsers.
  canShare: boolean;
  sharing: boolean;
  linkCopied: boolean;
  // Only the host sees the lock button.
  isHost: boolean;
  locked: boolean;
  onToggleLock: () => void;
  // Chosen devices ("" = system default) and whether speakers can be chosen.
  micId: string;
  speakerId: string;
  canChooseSpeaker: boolean;
  onChooseMic: (deviceId: string) => void;
  onChooseSpeaker: (deviceId: string) => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleStreamMute: () => void;
  onToggleNoiseCancellation: () => void;
  onToggleScreenShare: () => void;
  onCopyInvite: () => void;
  onLeave: () => void;
};

export function CallControls(props: CallControlsProps) {
  const {
    muted,
    micAllowed,
    reconnecting,
    deafened,
    streamHasAudio,
    streamMuted,
    noiseCancellation,
    canShare,
    sharing,
    linkCopied,
  } = props;
  const muteLabel = muted ? "Unmute microphone" : "Mute microphone";
  const deafenLabel = deafened
    ? "Undeafen (hear others)"
    : "Deafen (stop hearing others)";
  const streamLabel = streamMuted ? "Unmute stream sound" : "Mute stream sound";
  const shareLabel = sharing ? "Stop screen share" : "Start screen share";
  const inviteLabel = linkCopied ? "Link copied" : "Copy invite link (includes key)";
  const [devicesOpen, setDevicesOpen] = useState(false);

  return (
    <div className="controls" aria-label="Call controls">
      {devicesOpen ? (
        <DeviceMenu
          canChooseSpeaker={props.canChooseSpeaker}
          micId={props.micId}
          onChooseMic={props.onChooseMic}
          onChooseSpeaker={props.onChooseSpeaker}
          speakerId={props.speakerId}
        />
      ) : null}
      <button
        aria-disabled={micAllowed ? undefined : true}
        aria-label={muteLabel}
        className={muted ? "icon-button danger" : "icon-button active"}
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
        aria-pressed={deafened}
        className={deafened ? "icon-button danger" : "icon-button active"}
        onClick={props.onToggleDeafen}
        title={deafenLabel}
        type="button"
      >
        {deafened ? <HeadphoneOff /> : <Headphones />}
      </button>
      {streamHasAudio ? (
        <button
          aria-label={streamLabel}
          aria-pressed={streamMuted}
          className={streamMuted ? "icon-button danger" : "icon-button active"}
          onClick={props.onToggleStreamMute}
          title={streamLabel}
          type="button"
        >
          {streamMuted ? <VolumeX /> : <Volume2 />}
        </button>
      ) : null}
      <button
        aria-label={
          noiseCancellation ? "Turn off noise cancellation" : "Turn on noise cancellation"
        }
        aria-pressed={noiseCancellation}
        className={noiseCancellation ? "icon-button active" : "icon-button"}
        onClick={props.onToggleNoiseCancellation}
        title={noiseCancellation ? "Noise cancellation on" : "Noise cancellation off"}
        type="button"
      >
        <AudioLines />
      </button>
      <button
        aria-expanded={devicesOpen}
        aria-label="Audio devices"
        className={devicesOpen ? "icon-button active" : "icon-button"}
        onClick={() => setDevicesOpen((open) => !open)}
        title="Choose microphone and speaker"
        type="button"
      >
        <Settings2 />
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
      {props.isHost ? (
        <button
          aria-label={props.locked ? "Unlock room" : "Lock room"}
          aria-pressed={props.locked}
          className={props.locked ? "icon-button active" : "icon-button"}
          disabled={reconnecting}
          onClick={props.onToggleLock}
          title={
            props.locked
              ? "Room locked: nobody new can join. Click to unlock."
              : "Lock the room so nobody new can join"
          }
          type="button"
        >
          {props.locked ? <Lock /> : <LockOpen />}
        </button>
      ) : null}
      <button
        aria-label={inviteLabel}
        className={linkCopied ? "icon-button active" : "icon-button"}
        onClick={props.onCopyInvite}
        title={inviteLabel}
        type="button"
      >
        {linkCopied ? <Check /> : <Link2 />}
      </button>
      <button
        aria-label="Leave room"
        className="icon-button danger"
        onClick={props.onLeave}
        title="Leave room"
        type="button"
      >
        <PhoneOff />
      </button>
    </div>
  );
}

import {
  AudioLines,
  Check,
  HeadphoneOff,
  Headphones,
  Link2,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Volume2,
  VolumeX,
} from "lucide-react";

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

  return (
    <div className="controls" aria-label="Call controls">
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

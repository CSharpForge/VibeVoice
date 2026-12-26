import { Check, Crown, Link2, Lock, LockOpen, Mic, MicOff, MonitorUp, UserX } from "lucide-react";
import { useState } from "react";

export type ParticipantView = {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  isSharing: boolean;
  // The room's host, as the room's metadata says (lib/host.ts).
  isHost: boolean;
  micOn: boolean;
};

export function ParticipantsPanel({
  participants,
  volumes,
  onVolumeChange,
  canModerate,
  onMute,
  onRemove,
  linkCopied,
  onCopyInvite,
  isHost,
  locked,
  lockDisabled,
  onToggleLock,
}: {
  participants: ParticipantView[];
  // Local-only level for each person's voice, in percent (100 = normal).
  volumes: Record<string, number>;
  onVolumeChange: (identity: string, percent: number) => void;
  // Host controls, shown to the host for everyone but themselves.
  canModerate: boolean;
  onMute: (identity: string) => void;
  onRemove: (identity: string) => void;
  // True for a moment after the invite link was copied.
  linkCopied: boolean;
  onCopyInvite: () => void;
  // Only the host sees the lock button.
  isHost: boolean;
  locked: boolean;
  lockDisabled: boolean;
  onToggleLock: () => void;
}) {
  // Removing takes a second click, so a slip does not throw someone out.
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <aside className="participants-panel" aria-label="Participants">
      <div className="panel-title">
        <span>People</span>
        <span>{participants.length}</span>
      </div>
      <div className="people-actions">
        <button
          aria-label={linkCopied ? "Link copied" : "Copy invite link (includes key)"}
          className="button secondary"
          onClick={onCopyInvite}
          title="Copies a link that lets anyone who has it join"
          type="button"
        >
          {linkCopied ? <Check size={16} /> : <Link2 size={16} />}
          {linkCopied ? "Link copied" : "Invite"}
        </button>
        {isHost ? (
          <button
            className="button secondary"
            disabled={lockDisabled}
            onClick={onToggleLock}
            title={
              locked
                ? "Nobody new can join. Unlock to let people in."
                : "Lock the room so nobody new can join"
            }
            type="button"
          >
            {locked ? <Lock size={16} /> : <LockOpen size={16} />}
            {locked ? "Unlock room" : "Lock room"}
          </button>
        ) : null}
      </div>
      <div className="participant-list">
        {participants.map((participant) => {
          const volume = volumes[participant.identity] ?? 100;
          const moderatable = canModerate && !participant.isLocal && !participant.isHost;
          return (
            <div className="participant" key={participant.identity}>
              <div className="avatar">{participant.name.slice(0, 1)}</div>
              <div className="participant-name">
                {participant.name}
                {participant.isLocal ? " (you)" : ""}
              </div>
              {participant.isHost ? (
                <span className="host-tag" title="Host">
                  <Crown aria-label="Host" size={14} />
                </span>
              ) : null}
              {participant.isSpeaking ? <Mic size={14} /> : null}
              {participant.isSharing ? <MonitorUp size={14} /> : null}
              {participant.isLocal ? null : (
                <input
                  aria-label={`Volume for ${participant.name}`}
                  aria-valuetext={`${volume}%`}
                  className="volume"
                  max={200}
                  min={0}
                  onChange={(event) =>
                    onVolumeChange(participant.identity, Number(event.target.value))
                  }
                  step={5}
                  title={`${volume}% (only you hear this change)`}
                  type="range"
                  value={volume}
                />
              )}
              {moderatable ? (
                <div className="host-actions">
                  <button
                    aria-label={`Mute ${participant.name}`}
                    className="mini-button"
                    disabled={!participant.micOn}
                    onClick={() => onMute(participant.identity)}
                    title={
                      participant.micOn
                        ? "Mute their microphone (they can unmute)"
                        : "Their microphone is off"
                    }
                    type="button"
                  >
                    <MicOff size={14} />
                  </button>
                  {confirming === participant.identity ? (
                    <button
                      className="mini-button danger"
                      onBlur={() => setConfirming(null)}
                      onClick={() => {
                        setConfirming(null);
                        onRemove(participant.identity);
                      }}
                      type="button"
                    >
                      Remove?
                    </button>
                  ) : (
                    <button
                      aria-label={`Remove ${participant.name}`}
                      className="mini-button"
                      onClick={() => setConfirming(participant.identity)}
                      title="Remove from the room (lock the room to keep them out)"
                      type="button"
                    >
                      <UserX size={14} />
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

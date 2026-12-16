import { Mic, MonitorUp } from "lucide-react";

export type ParticipantView = {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  isSharing: boolean;
};

export function ParticipantsPanel({
  participants,
  volumes,
  onVolumeChange,
}: {
  participants: ParticipantView[];
  // Local-only level for each person's voice, in percent (100 = normal).
  volumes: Record<string, number>;
  onVolumeChange: (identity: string, percent: number) => void;
}) {
  return (
    <aside className="participants-panel" aria-label="Participants">
      <div className="panel-title">
        <span>People</span>
        <span>{participants.length}</span>
      </div>
      <div className="participant-list">
        {participants.map((participant) => {
          const volume = volumes[participant.identity] ?? 100;
          return (
            <div className="participant" key={participant.identity}>
              <div className="avatar">{participant.name.slice(0, 1)}</div>
              <div className="participant-name">
                {participant.name}
                {participant.isLocal ? " (you)" : ""}
              </div>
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
            </div>
          );
        })}
      </div>
    </aside>
  );
}

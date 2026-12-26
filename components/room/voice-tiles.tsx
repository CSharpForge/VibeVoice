import { MicOff } from "lucide-react";

import type { ParticipantView } from "./participants-panel";

// The stage while no screen is shared: everyone in the call, lit up while they
// speak. Volume and host actions stay in the People list.
export function VoiceTiles({ participants }: { participants: ParticipantView[] }) {
  return (
    <div className="voice-stage">
      <ul aria-label="In the call" className="voice-tiles">
        {participants.map((participant) => (
          <li
            className={participant.isSpeaking ? "voice-tile speaking" : "voice-tile"}
            key={participant.identity}
          >
            <div aria-hidden="true" className="avatar">
              {participant.name.slice(0, 1)}
            </div>
            <div className="voice-tile-name">
              <span className="participant-name">
                {participant.isLocal ? "You" : participant.name}
              </span>
              {participant.micOn ? null : <MicOff aria-label="Microphone off" size={14} />}
            </div>
          </li>
        ))}
      </ul>
      {participants.length === 1 ? (
        <p className="note">
          Nobody else is here yet. Use Invite in the People list to copy a link
          for them.
        </p>
      ) : null}
    </div>
  );
}

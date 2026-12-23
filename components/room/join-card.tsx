import { KeyRound, Mic } from "lucide-react";
import type { FormEvent } from "react";

export function JoinCard({
  roomId,
  heading,
  displayName,
  roomKey,
  connecting,
  error,
  onDisplayNameChange,
  onRoomKeyChange,
  onSubmit,
}: {
  roomId: string;
  heading: string;
  displayName: string;
  roomKey: string;
  connecting: boolean;
  error: string;
  onDisplayNameChange: (value: string) => void;
  onRoomKeyChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className="join-card" onSubmit={onSubmit}>
      <p className="kicker">Room {roomId}</p>
      <h1>{heading}</h1>
      <p>
        Your name and key are used only to enter this LiveKit room. No account
        is created. By joining you accept the{" "}
        <a href="/terms" rel="noreferrer" target="_blank">
          terms of use
        </a>
        ; the{" "}
        <a href="/privacy" rel="noreferrer" target="_blank">
          privacy notice
        </a>{" "}
        says how your data is used.
      </p>
      <div className="form-stack">
        <div className="field">
          <label htmlFor="display-name">Display name (optional)</label>
          <input
            className="input"
            id="display-name"
            maxLength={42}
            onChange={(event) => onDisplayNameChange(event.target.value)}
            placeholder="Leave empty for a random name"
            value={displayName}
          />
        </div>
        <div className="field">
          <label htmlFor="room-key">Room key</label>
          <input
            className="input"
            id="room-key"
            onChange={(event) => onRoomKeyChange(event.target.value)}
            placeholder="Paste room key"
            required
            value={roomKey}
          />
        </div>
        <button className="button" disabled={connecting} type="submit">
          <KeyRound size={18} />
          {connecting ? "Joining" : "Join room"}
        </button>
        {error ? <p className="error">{error}</p> : null}
      </div>
    </form>
  );
}

// Shown just before the browser's own microphone prompt, which a page cannot
// replace, so that prompt is not a surprise.
export function MicIntroDialog({
  onContinue,
  onListenOnly,
}: {
  onContinue: () => void;
  onListenOnly: () => void;
}) {
  return (
    <div className="modal-backdrop">
      <div
        aria-labelledby="mic-intro-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <Mic size={28} />
        <h2 id="mic-intro-title">Allow your microphone</h2>
        <p>
          Natuvella needs your microphone so the room can hear you. Your browser
          will ask for permission next: choose <strong>Allow</strong>. Audio
          goes only to people in this room and is never recorded.
        </p>
        <div className="modal-actions">
          <button autoFocus className="button" onClick={onContinue} type="button">
            Continue
          </button>
          <button className="button secondary" onClick={onListenOnly} type="button">
            Listen only
          </button>
        </div>
      </div>
    </div>
  );
}

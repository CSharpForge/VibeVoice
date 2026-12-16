import { Send, Users } from "lucide-react";
import { type FormEvent, useState } from "react";

import { MAX_CHAT_LENGTH } from "../../lib/chat";

export type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  mine: boolean;
};

export function ChatPanel({
  messages,
  disabled,
  onSend,
}: {
  messages: ChatMessage[];
  // While reconnecting there is nobody to send to.
  disabled: boolean;
  // Resolves true once the message went out; on false the draft is kept.
  onSend: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || disabled) {
      return;
    }
    if (await onSend(text)) {
      setDraft("");
    }
  }

  return (
    <aside className="chat-panel" aria-label="Ephemeral chat">
      <div className="panel-title">
        <span>Ephemeral chat</span>
        <Users size={16} />
      </div>
      <div className="messages" role="log">
        {messages.length === 0 ? (
          <p className="note">
            Messages appear here only while this browser tab is in the room.
          </p>
        ) : (
          messages.map((message) => (
            <div className="message" key={message.id}>
              <strong>{message.mine ? "You" : message.sender}</strong>
              <span>{message.text}</span>
            </div>
          ))
        )}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input
          className="input"
          maxLength={MAX_CHAT_LENGTH}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Send without history"
          value={draft}
        />
        <button
          aria-label="Send message"
          className="button"
          disabled={disabled}
          title={disabled ? "Reconnecting…" : undefined}
          type="submit"
        >
          <Send size={18} />
        </button>
      </form>
    </aside>
  );
}

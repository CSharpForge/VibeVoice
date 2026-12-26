import { ArrowDown, Send } from "lucide-react";
import { type FormEvent, useLayoutEffect, useRef, useState } from "react";

import { MAX_CHAT_LENGTH } from "../../lib/chat";
import { splitLinks } from "../../lib/links";

// Within this many pixels of the end still counts as reading the newest.
const AT_END_PX = 40;

export type ChatMessage = {
  id: string;
  sender: string;
  text: string;
  mine: boolean;
};

export function ChatPanel({
  messages,
  disabled,
  selected,
  onSend,
}: {
  messages: ChatMessage[];
  // While reconnecting there is nobody to send to.
  disabled: boolean;
  // Whether narrow screens currently show the chat (wide ones always do).
  selected: boolean;
  // Resolves true once the message went out; on false the draft is kept.
  onSend: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);
  // Scrolled up: the newest message at that moment. null = following the chat.
  const [readUpTo, setReadUpTo] = useState<string | null>(null);
  const followingRef = useRef(true);
  const newest = messages.at(-1);
  const newestId = newest?.id;
  const newestIsMine = newest?.mine ?? false;
  const hasNewBelow = readUpTo !== null && newestId !== readUpTo;

  function scrollToEnd() {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }

  // Follow new messages, unless the person scrolled up to read older ones.
  // Their own message always takes them to the end. Also runs when a narrow
  // screen switches to the chat, which could not scroll while hidden.
  useLayoutEffect(() => {
    if (followingRef.current || newestIsMine) {
      scrollToEnd();
    }
  }, [newestId, newestIsMine, selected]);

  function onScroll() {
    const list = listRef.current;
    // A hidden list has no height and says nothing about what was read.
    if (!list || list.clientHeight === 0) {
      return;
    }
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight <= AT_END_PX;
    followingRef.current = atEnd;
    setReadUpTo((current) => (atEnd ? null : (current ?? newestId ?? null)));
  }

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
      </div>
      <div className="messages" onScroll={onScroll} ref={listRef} role="log">
        {messages.length === 0 ? (
          <p className="note">
            Messages appear here only while this browser tab is in the room.
          </p>
        ) : (
          messages.map((message) => (
            <div className="message" key={message.id}>
              <strong>{message.mine ? "You" : message.sender}</strong>
              <span>
                <MessageText text={message.text} />
              </span>
            </div>
          ))
        )}
      </div>
      {hasNewBelow ? (
        <button className="new-messages" onClick={scrollToEnd} type="button">
          <ArrowDown size={14} /> New messages
        </button>
      ) : null}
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

// Plain text with web addresses made clickable. React escapes all of it.
function MessageText({ text }: { text: string }) {
  return splitLinks(text).map((part, index) =>
    part.href ? (
      <a href={part.href} key={index} rel="noopener noreferrer nofollow" target="_blank">
        {part.text}
      </a>
    ) : (
      part.text
    ),
  );
}

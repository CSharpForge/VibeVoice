import { MessageSquare, Users } from "lucide-react";

export type SidePanel = "people" | "chat";

// Only shown on narrow screens, where People and Chat take turns below the
// call. Wide screens show both, so these are plain toggle buttons rather than
// ARIA tabs, whose panels would then not match what is on screen.
export function SidePanelTabs({
  selected,
  peopleCount,
  unread,
  onSelect,
}: {
  selected: SidePanel;
  peopleCount: number;
  // Chat messages that arrived while the chat was not shown.
  unread: number;
  onSelect: (panel: SidePanel) => void;
}) {
  return (
    <div aria-label="Side panel" className="tabs side-tabs" role="group">
      <button
        aria-pressed={selected === "people"}
        className={selected === "people" ? "tab active" : "tab"}
        onClick={() => onSelect("people")}
        type="button"
      >
        <Users size={16} /> People ({peopleCount})
      </button>
      <button
        aria-label={unread > 0 ? `Chat, ${unread} unread` : "Chat"}
        aria-pressed={selected === "chat"}
        className={selected === "chat" ? "tab active" : "tab"}
        onClick={() => onSelect("chat")}
        type="button"
      >
        <MessageSquare size={16} /> Chat
        {unread > 0 ? <span className="unread">{unread > 99 ? "99+" : unread}</span> : null}
      </button>
    </div>
  );
}

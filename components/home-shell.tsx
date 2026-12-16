"use client";

import {
  Copy,
  Crown,
  DoorOpen,
  KeyRound,
  Link2,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";

type CreatedRoom = {
  roomId: string;
  roomKey: string;
  // Lets its holder lock the room, mute and remove people. Only in the host
  // link, never in the link or key that guests get.
  hostKey: string;
  joinUrl: string;
};

const REPO_URL = "https://github.com/CSharpForge/VibeVoice";

/** The GitHub mark from GitHub's Primer Octicons (mark-github-16, MIT). */
function GitHubMark() {
  return (
    <svg aria-hidden="true" height={18} viewBox="0 0 16 16" width={18}>
      <path
        d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"
        fill="currentColor"
      />
    </svg>
  );
}

export function HomeShell() {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [room, setRoom] = useState<CreatedRoom | null>(null);
  const [joinUrl, setJoinUrl] = useState("");
  const [roomKey, setRoomKey] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const appName = process.env.NEXT_PUBLIC_APP_NAME ?? "Natuvella";

  async function createPrivateRoom() {
    setIsCreating(true);
    setNotice("");
    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        throw new Error("Room creation failed.");
      }
      const created = (await response.json()) as Omit<CreatedRoom, "joinUrl">;
      // Built here from the address bar, not by the server (see lib/rooms.ts).
      setRoom({
        ...created,
        joinUrl: new URL(`/room/${created.roomId}`, window.location.origin).toString(),
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Room creation failed.");
    } finally {
      setIsCreating(false);
    }
  }

  function joinExistingRoom() {
    setNotice("");
    try {
      const url = new URL(joinUrl.trim());
      // A link copied with "Copy link with key" already carries the key in its
      // fragment, so the separate key field may stay empty.
      const fragment = new URLSearchParams(url.hash.slice(1));
      const key = roomKey.trim() || fragment.get("key")?.trim() || "";
      // A pasted host link keeps its host key.
      const host = fragment.get("host")?.trim();
      if (!key) {
        setNotice("Paste the room key before joining.");
        return;
      }
      // Full navigation on purpose: the key must only ever live in the fragment.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `${url.pathname}#key=${encodeURIComponent(key)}${
        host ? `&host=${encodeURIComponent(host)}` : ""
      }`;
    } catch {
      setNotice("Paste a valid room link.");
    }
  }

  // The key goes in the fragment (#key=), which browsers never send to the
  // server; the room page reads it into the form and strips it from the URL.
  function linkWithKey(created: CreatedRoom) {
    return `${created.joinUrl}#key=${encodeURIComponent(created.roomKey)}`;
  }

  function hostLink(created: CreatedRoom) {
    return `${linkWithKey(created)}&host=${encodeURIComponent(created.hostKey)}`;
  }

  async function copy(value: string, label: string) {
    await navigator.clipboard.writeText(value);
    setNotice(`${label} copied.`);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Sparkles size={18} />
          </span>
          <span>{appName}</span>
        </div>
        <div className="topbar-actions">
          <div className="privacy-chip">
            <ShieldCheck size={16} />
            Ephemeral by default
          </div>
          <a
            aria-label="Source code on GitHub"
            className="icon-link"
            href={REPO_URL}
            title="Source code on GitHub"
          >
            <GitHubMark />
          </a>
        </div>
      </header>

      <section className="home-grid">
        <div className="hero-panel">
          <div className="hero-content">
            <p className="kicker">Self-hosted private rooms</p>
            <h1>Voice, chat, and screen share with no memory.</h1>
            <p className="hero-copy">
              Create a room, send the link and key, talk with your people, then
              leave no room history behind. No accounts. No database. No
              recordings.
            </p>
            <p className="note">
              Calls are encrypted in transit but not end-to-end, and servers
              keep short-lived technical logs. See the{" "}
              <a href="/privacy">privacy notice</a> for details.
            </p>
          </div>

          <div className="proof-row" aria-label="Privacy defaults">
            <div className="proof">
              <strong>No accounts</strong>
              <span>
                Names are optional and only shown to people in the room.
              </span>
            </div>
            <div className="proof">
              <strong>No storage</strong>
              <span>Text uses LiveKit data packets and is not persisted.</span>
            </div>
            <div className="proof">
              <strong>Self-hosted media</strong>
              <span>Voice and screen share run on a LiveKit server the site owner operates.</span>
            </div>
          </div>
        </div>

        <div className="action-panel">
          <div className="tabs" role="tablist" aria-label="Room actions">
            <button
              className={mode === "create" ? "tab active" : "tab"}
              onClick={() => setMode("create")}
              type="button"
            >
              <Plus size={16} /> Create
            </button>
            <button
              className={mode === "join" ? "tab active" : "tab"}
              onClick={() => setMode("join")}
              type="button"
            >
              <DoorOpen size={16} /> Join
            </button>
          </div>

          {mode === "create" ? (
            <div className="form-stack">
              <p className="note">
                Room access is split into a link and a separate key. Share them
                through different channels when you want a little more friction.
              </p>
              <button
                className="button"
                disabled={isCreating}
                onClick={createPrivateRoom}
                type="button"
              >
                <Lock size={18} />
                {isCreating ? "Creating room" : "Create private room"}
              </button>

              {room ? (
                <div className="generated-room">
                  <div className="field">
                    <label>Room link</label>
                    <div className="copy-line">
                      <div className="mono">{room.joinUrl}</div>
                      <button
                        aria-label="Copy room link"
                        className="button secondary"
                        onClick={() => copy(room.joinUrl, "Room link")}
                        type="button"
                      >
                        <Copy size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="field">
                    <label>Room key</label>
                    <div className="copy-line">
                      <div className="mono">{room.roomKey}</div>
                      <button
                        aria-label="Copy room key"
                        className="button secondary"
                        onClick={() => copy(room.roomKey, "Room key")}
                        type="button"
                      >
                        <KeyRound size={16} />
                      </button>
                    </div>
                  </div>

                  <button
                    className="button secondary"
                    onClick={() =>
                      copy(
                        linkWithKey(room),
                        "Link with key (anyone with it can join)",
                      )
                    }
                    type="button"
                  >
                    <Link2 size={16} /> Copy link with key
                  </button>

                  <button
                    className="button secondary"
                    onClick={() =>
                      copy(hostLink(room), "Host link (keep it to yourself)")
                    }
                    title="Opens the room with host controls: lock it, mute or remove people"
                    type="button"
                  >
                    <Crown size={16} /> Copy host link
                  </button>

                  <a
                    className="button"
                    href={`/room/${room.roomId}#key=${encodeURIComponent(room.roomKey)}&host=${encodeURIComponent(room.hostKey)}`}
                  >
                    Open room as host
                  </a>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="form-stack">
              <div className="field">
                <label htmlFor="room-link">Room link</label>
                <input
                  className="input"
                  id="room-link"
                  onChange={(event) => setJoinUrl(event.target.value)}
                  placeholder="https://your-domain/room/..."
                  value={joinUrl}
                />
              </div>
              <div className="field">
                <label htmlFor="room-key">Room key</label>
                <input
                  className="input"
                  id="room-key"
                  onChange={(event) => setRoomKey(event.target.value)}
                  placeholder="Paste the separate key"
                  value={roomKey}
                />
              </div>
              <button className="button" onClick={joinExistingRoom} type="button">
                <DoorOpen size={18} /> Join room
              </button>
            </div>
          )}

          {notice ? <p className="note">{notice}</p> : null}
        </div>
      </section>

      <footer className="site-footer">
        <a href="/privacy">Privacy notice</a>
        <span>Free and open source.</span>
        <a href={`${REPO_URL}/blob/main/LICENSE`} rel="license">
          MIT License
        </a>
        <a href={REPO_URL}>Source code on GitHub</a>
      </footer>
    </main>
  );
}

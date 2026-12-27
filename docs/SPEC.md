# Natuvella — Feature Specification

Status: derived from the current implementation and README (the project had no written specs).
Keywords **MUST**, **SHOULD**, **MAY** follow RFC 2119. Each requirement has an ID so tests and
reports can reference it. "Verification" says how it is checked (U = unit test, A = API test against
the running app, B = browser/UI test, M = manual/needs a LiveKit server).

## 1. Purpose and scope

Natuvella provides private, ephemeral voice rooms with text chat and screen sharing. Media and
signalling run on the operator's own self-hosted LiveKit OSS server. The web app only creates room
credentials and issues short-lived LiveKit access tokens.

Out of scope: accounts, persistence, recording, hosting LiveKit itself. Moderation exists only as host controls held by the first person to join a room (§8.4).

## 2. Privacy model (non-functional, applies to every feature)

| ID | Requirement | Verification |
|----|-------------|--------------|
| PRV-1 | The app MUST NOT require or create user accounts. | A, review |
| PRV-2 | The app MUST NOT use a database or persist rooms, participants, or messages server-side. | review |
| PRV-3 | The app MUST NOT record audio, screen share, or calls. Issued tokens MUST NOT grant recording or admin rights. | U |
| PRV-4 | Text chat MUST travel only as LiveKit data packets (topic `chat`) and live only in connected browsers' memory. | M, review |
| PRV-5 | The app's own code MUST NOT load remote fonts, CDNs, analytics, or other third-party runtime assets. Exception (decision 2026-12-16): Cloudflare Web Analytics, which Cloudflare injects at the edge on the proxied production site; it MUST stay disclosed on `/privacy` (PRV-8). Its beacon sends the page address without query string or fragment, so the room key never reaches it. | B (network log), review |
| PRV-6 | Responses carrying credentials (room key, token) MUST send `Cache-Control: no-store`. | A |
| PRV-7 | The room key MUST NOT be sent to the server except in the token request body. It lives in the URL fragment. | review |
| PRV-8 | A public privacy notice at `/privacy` MUST describe what is not stored, what is processed, and what servers log, and MUST name Cloudflare as the proxy for the website (it terminates TLS and so sees the join request, room key included) and its Web Analytics script. It MUST name the company that hosts the contact mailbox. It MUST also name who runs the site and from where (`lib/operator.ts`), and state the contact address, the legal grounds, that consent can be withdrawn, that there are no automated decisions, where data is processed, people's rights with the one-month reply and the authority to complain to, how Do Not Track and Global Privacy Control are handled, the children's age limit and the date of the last change. | U, B |
| PRV-9 | LiveKit logs at `warn` and container logs are size-capped so IPs and timestamps rotate out quickly. | review (deploy settings) |
| PRV-10 | The Content-Security-Policy MUST limit the browser's connections to this site and the configured LiveKit server, and MUST NOT allow inline styles. | U, B |
| PRV-11 | Public terms of use at `/terms`, linked from the home page footer and the join form, MUST name who runs the site, say that it is free, what is not allowed, how to report misuse and ask for a review, that emergency services cannot be reached, that mandatory consumer rights stay, who owns the content and the code, and why the terms may change. They MUST NOT name an applicable law or a registered company that the owner has not confirmed. | U, B |

## 3. Configuration

| ID | Requirement | Verification |
|----|-------------|--------------|
| CFG-1 | The app MUST read `APP_SECRET`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` from the environment and fail the token request if any is missing. | A |
| CFG-2 | `ROOM_TOKEN_TTL_SECONDS` MAY be set; it MUST default to 3600 and fall back to 3600 when not a positive integer. | U/A |
| CFG-3 | `NEXT_PUBLIC_APP_NAME` MAY override the displayed brand name (default "Natuvella"). | B |
| CFG-4 | A missing-config failure MUST NOT disclose internal variable names to the client. | A (see GAP-3) |
| CFG-5 | `LIVEKIT_API_URL` MAY set where the app calls LiveKit's server API; it defaults to `LIVEKIT_URL` with `ws`→`http`. | U |

## 4. Room creation — `POST /api/rooms`

| ID | Requirement | Verification |
|----|-------------|--------------|
| ROOM-1 | Returns `{ roomId, roomKey }` with status 200 and nothing else. There is no host key: whoever joins the room first becomes its host (MOD-7). | U/A |
| ROOM-2 | `roomId` MUST be 9 random bytes and `roomKey` 18 random bytes from a CSPRNG, base64url-encoded. | U |
| ROOM-3 | The home page builds the room link as `<origin>/room/<roomId>` from its own `window.location.origin`; the plain link MUST NOT contain the key. | U/B |
| ROOM-4 | Every call MUST return a fresh, distinct id and key. | A |
| ROOM-5 | No server state is created; the call is idempotent from the server's view. | review |
| ROOM-6 | The server MUST NOT build links from client-supplied headers (`Host`, `X-Forwarded-*`). | review |

## 5. Private room naming

| ID | Requirement | Verification |
|----|-------------|--------------|
| NAME-1 | The LiveKit room name MUST be `room_` + first 48 chars of base64url(HMAC-SHA256(APP_SECRET, `roomId:roomKey`)). | U |
| NAME-2 | The same (secret, id, key) MUST always yield the same name; changing any input MUST change it. | U |
| NAME-3 | The name MUST NOT reveal the room id or key. | U |

## 6. Join token — `POST /api/livekit-token`

| ID | Requirement | Verification |
|----|-------------|--------------|
| TOK-1 | Body MUST be JSON `{ roomId, roomKey, displayName }`, optionally with `previousToken`; invalid JSON or missing fields → 400. Anything else (such as an old `hostKey`) is ignored. | A |
| TOK-2 | `roomId` MUST match `^[A-Za-z0-9_-]{8,80}$`; `roomKey` `^[A-Za-z0-9_-]{16,160}$`; otherwise 400. | U/A |
| TOK-3 | `displayName` is trimmed and inner whitespace collapsed; length MUST be 1–42 after normalisation; otherwise 400. | U/A |
| TOK-4 | On success returns `{ token, url }` (200) where `url` is `LIVEKIT_URL`. | A |
| TOK-5 | The token MUST be a LiveKit JWT signed with the API key/secret, scoped to exactly the derived room, with the display name as `name`, valid for the configured TTL. | U |
| TOK-6 | Grants MUST be: roomJoin, canPublish, canPublishData, canSubscribe. No canUpdateOwnMetadata (it would let people rename themselves past the 42-character limit or pose as someone else), and no admin, record, or hidden grants. | U |
| TOK-7 | Each token MUST carry a unique participant identity (`<roomName>_<uuid>`). A valid `previousToken` this server issued for the same room returns its identity again (so a rejoin is the same person), unless the host removed that identity. | A |
| TOK-11 | No token marks anyone as host and the response has no `host` field; who is host lives only in the room's metadata (MOD-7). | A |
| TOK-12 | While the room is locked and someone is in it, the token is refused (403, "This room is locked…") unless the request has a `previousToken` whose identity was not removed. A locked room that everyone has left lets the next person in (they become its host). If LiveKit's server API is unreachable the room counts as unlocked and the error is logged. | A |
| TOK-8 | Any valid (id, key) pair yields a token; the server does not check that the room "exists" (rooms are implicit). A wrong key therefore lands in a different, empty room. | A |
| TOK-9 | Server errors MUST return 500 with `{ error }` and `no-store`; the message SHOULD be generic. | A (see GAP-3) |
| TOK-10 | `/api/rooms`, `/api/livekit-token` and `/api/moderate` MUST be rate-limited per IP. Done at the edge by a Cloudflare rate-limiting rule (server setup notes); a blocked request gets 429 and the room page says "Too many attempts. Wait a few seconds and try again." | A (see GAP-2) |

## 7. Home page (`/`)

| ID | Requirement | Verification |
|----|-------------|--------------|
| HOME-1 | Shows Create and Join tabs; Create is the default. | B |
| HOME-2 | "Create private room" calls `/api/rooms` and shows "Open room" and "Copy invite" first; the room link and the room key stay available as separate, individually copyable values under "Share link and key separately", closed by default. If copying fails, a notice says so and that part opens. | B/U |
| HOME-3 | An "Open room" action navigates to `/room/<roomId>` carrying the key to the room page. | B/U (see GAP-1) |
| HOME-2a | A "Copy invite" button copies `<room link>#key=<key>`; the key sits in the fragment, so the room page pre-fills it (JOIN-2). The plain room link stays keyless (ROOM-3). | B/U |
| HOME-4 | Join tab: user pastes a room link and key; the key field MAY be left empty when the link carries `#key=`; no key anywhere → notice "Paste the room key before joining."; invalid URL → "Paste a valid room link."; otherwise navigates to the room page with the key. | B/U |
| HOME-5 | Creation failure shows an error notice and re-enables the button. | B |
| HOME-6 | The top bar shows a live count of open rooms and the people in them ("2 rooms · 5 people live now", "No rooms open right now"), from `GET /api/stats`. It refreshes every 15 seconds while the tab is visible and right away when it is shown again; it is hidden until the first answer and whenever the count is unavailable. | U/B |
| HOME-7 | `GET /api/stats` returns `{ rooms, people }`: LiveKit rooms named `room_…` with at least one participant, and the sum of their participants. LiveKit is asked at most once every 5 seconds; the answer is shared by all visitors and never stored. Responses carry `Cache-Control: no-store`; if LiveKit or the configuration is unavailable it answers 503 with a generic error. | U/A |

## 8. Room page (`/room/[roomId]`)

### 8.1 Pre-join

| ID | Requirement | Verification |
|----|-------------|--------------|
| JOIN-1 | Shows heading "Join private room" with an optional Display name (max 42) and a required Room key field. Leaving the name empty joins under a random name such as "Swift Otter". | B/U |
| JOIN-2 | The key field is pre-filled when the key was supplied by the link. | B |
| JOIN-3 | Submitting calls `/api/livekit-token`; on non-OK response shows the server's error message and returns to the form. | B/U |
| JOIN-4 | While connecting the button is disabled and reads "Joining". | B |
| JOIN-5 | After a successful join, the display name, key, whether the person joined listen-only, and the last LiveKit token are kept in the tab's `sessionStorage`. Reloading the page rejoins automatically (no form, no microphone explainer if they joined listen-only). Leaving on purpose, or a failed rejoin, erases it; closing the tab discards it. An invite link with `#key=` takes precedence over it. | B/U |

### 8.2 In room (requires LiveKit)

| ID | Requirement | Verification |
|----|-------------|--------------|
| LIVE-1 | After connect, the microphone is enabled by default and audio playback is started. | M |
| LIVE-1a | The microphone stays off, and its button looks unavailable, until the browser has granted microphone permission. Pressing it while blocked repeats the "Microphone is blocked" reminder. When the permission becomes granted (watched through the Permissions API), the mic turns on by itself and the reminder clears. Browsers that cannot report the permission keep the click-to-enable behaviour. | B/U |
| LIVE-1b | Each other participant has a volume slider (0 to 200 %, default 100 %) in the People list. It changes only what that listener hears of that person's voice, is not sent to anyone, and resets when the listener leaves. Voices play through Web Audio (a gain node per voice) so they can be louder than 100 %; deafen still silences everything and restores the chosen level afterwards. The shared screen's sound has its own "Mute stream sound" button on the shared screen, next to its full-screen button, only shown while a share has sound (and always visible while muted), and is not affected by the slider. | B/U |
| LIVE-2 | Participant list shows every participant with name, "(you)" marker for self, a speaking indicator, and a screen-share indicator. | M |
| LIVE-3 | Mute toggle enables/disables the microphone and reflects state in label and style. | M |
| LIVE-4 | Screen-share toggle starts/stops sharing (with audio); the shared track is shown on the stage for all participants; otherwise everyone in the call is shown as a tile that lights up while they speak and marks a microphone that is off. Closing the browser's screen picker without choosing changes nothing and shows no message; any other failure says "Couldn't start screen sharing. Try again." and the call goes on. | M, U |
| LIVE-4a | One screen share per room at a time. Right after a share starts, the page calls `POST /api/screen-share` `{ roomId, roomKey, token }` with its LiveKit token. The server checks the token's identity and signature for that room (else 403), keeps the caller's share and stops every other share in the room, sound included, with a server mute through LiveKit's server API; if the caller's own share is no longer live it does nothing (409). Requests for one room run one at a time in the app server, so two people starting at once leave exactly one share. The person whose share was stopped sees "<name> started sharing, so your screen share stopped.", their capture ends and the share button goes back to start. Everyone's stage shows the newest live share and never goes blank while one is still live. | U |
| LIVE-5 | Remote audio tracks are attached on subscribe and removed on unsubscribe. | M |
| LIVE-8 | A "Copy invite link (includes key)" "Invite" control at the top of the People list copies `<origin>/room/<roomId>#key=<key>` and briefly shows "Link copied". | B/U |
| LIVE-9 | A noise-cancellation switch (on by default) in the "Audio settings" menu runs the microphone through RNNoise (`@sapphi-red/web-noise-suppressor`, an AudioWorklet loaded from this app's own origin) before it is sent, which handles clicks and keystrokes far better than the browser's built-in suppression. The mic is captured with echo cancellation and auto-gain but without the browser's noise suppression, which is used only as a fallback when RNNoise cannot run. Toggling applies to the live mic track, or on next unmute if there is none. Processing happens on the user's device. | B/U |
| LIVE-10 | An "Audio settings" button in the call controls opens a menu, closed by its button, Escape or a press elsewhere, to switch noise cancellation (LIVE-9) and choose the microphone and, where the browser can (`AudioContext.setSinkId`: Chrome, Edge), the speaker. A chosen microphone switches the live track through LiveKit (`switchActiveDevice`, noise cancellation kept) or is used the next time the mic is turned on, and is kept through every restart of the mic track. A chosen speaker moves every voice (the Web Audio context) and the screen share's sound (its element). The choice lives in the tab's memory only; a failed switch says so and keeps the previous device. | U, B |
| LIVE-11 | The call controls hold only microphone, deafen, screen share (where supported), audio settings and leave. Normal states are neutral; red means the microphone or hearing is off. | U, B |
| LIVE-12 | The room page is one screen high; the People list and the chat scroll inside themselves. Up to 1020 px wide, People and Chat take turns below the call, picked with two buttons; Chat shows how many messages arrived while it was hidden. | U, B |
| LIVE-6 | Leave disconnects and returns to the pre-join form, with chat, volumes, deafen and stream mute reset. Unmounting the page disconnects. | M, U |
| LIVE-7 | A deliberate server-initiated disconnect (participant removed, room deleted, same identity joined elsewhere) returns the UI to idle and clears participants and screen. | M |
| LIVE-7a | A lost connection (the client's network or the server going away, including a server restart) does not leave the room: the room view, chat, volumes and deafen stay, a "Connection lost. Reconnecting…" banner counts down, and the mic, screen-share and send controls are disabled. Reconnects are retried for 10 minutes from the drop, first by LiveKit itself (`reconnectPolicy`, resuming the same session) and, if it gives up early, by joining again with a fresh token. After 10 minutes the join form shows "The connection to the room was lost for 10 minutes…" and the session is kept, so a refresh tries again. | B/U |
| LIVE-7b | A room holds at most 25 people (`room.max_participants` in the LiveKit config). LiveKit refuses a join past that with the same bare error as an unreachable server, so the join form shows "Could not connect to the room. It may be full, or the voice server may be unreachable. Try again in a moment." | B |

### 8.3 Chat

| ID | Requirement | Verification |
|----|-------------|--------------|
| CHAT-1 | Messages are sent reliably as UTF-8 data packets with topic `chat`. | M |
| CHAT-2 | Outgoing messages are trimmed; empty messages are not sent; input max length is 500. | B/M |
| CHAT-3 | Incoming messages on other topics, empty, or >500 chars are ignored. | M |
| CHAT-4 | Own messages are shown as "You"; others by display name. History exists only in memory and is cleared when the person leaves the room (on purpose, by a final disconnect, or after 10 minutes without a connection) or reloads. A message that could not be sent stays in the input and "Message not sent. Try again." is shown. Only the last 200 messages are kept (`lib/chat.ts`), so a flood cannot slow down or exhaust anyone's tab. | U/B |
| CHAT-5 | Message text MUST be rendered as plain text (no HTML injection). `http(s)` addresses in it become links that show the full address and open in a new tab without referrer or opener; addresses with a user name in them and any other scheme stay text (`lib/links.ts`). | U, B |
| CHAT-6 | Each browser allows every sender a burst of 5 messages, then one per second (`lib/chat.ts`). Incoming messages past that are dropped; our own are not sent, stay in the input, and "You're sending messages too fast. Wait a moment." is shown. | U |
| CHAT-7 | The chat follows new messages. Someone who scrolled up stays where they are and gets a "New messages" button; sending a message returns to the end. | U, B |

### 8.4 Host controls (moderation)

| ID | Requirement | Verification |
|----|-------------|--------------|
| MOD-1 | There is no host link or host key. The home page shows "Open room" (`/room/<id>#key=<key>`), the same link as "Copy invite". A pasted old host link (`&host=…`) joins as a normal link. | U/B |
| MOD-2 | Everyone sees a crown next to the host. Only the host sees a "Lock room" button at the top of the People list and, next to everyone else, "Mute" (disabled while their mic is off) and "Remove" (needs a second click on "Remove?"). | U/B |
| MOD-3 | `POST /api/moderate` `{ roomId, roomKey, token, action, identity? }` with `action` one of claim, lock, unlock, remove, mute. `token` is the caller's LiveKit token for this room, which proves who they are. lock, unlock, remove and mute need the caller to be the room's host. Not the host, or no valid token → 403; bad input, an identity outside the room or the caller themselves as target → 400; empty room → 404; all with `no-store`. It uses LiveKit's server API; no client gets admin rights. | A |
| MOD-4 | The host, the lock and the removed identities (last 100) live in the LiveKit room's metadata, in LiveKit's memory, and are gone when the room is. Every tab shows "Room locked" in the top bar while it is locked. | A/B |
| MOD-5 | Remove records the identity first, then disconnects them. The removed person sees "The host removed you from this room." and their session is cleared. If they come back with their old token, the host's tab removes them again; a fresh join gets a new identity, or nothing while the room is locked. | A/U |
| MOD-6 | Mute mutes only the target's microphone; they can unmute themselves. | A |
| MOD-7 | The first person to join a room becomes its host: once connected, the room page sends `claim`, and the server records them as host if the recorded host is not in the room and they have been in it the longest (earliest join time, ties by identity; `lib/host.ts`). A host who reloads comes back as the same person and stays host. When the host leaves, the person who has been in the room the longest claims after 10 seconds (so a reloading host can come back first); alone in the room, at once. A removed identity cannot claim. When everyone has left, the room and its host are gone, and the next person to join becomes host. | U/A |

## 9. Deployment

| ID | Requirement | Verification |
|----|-------------|--------------|
| DEP-1 | `npm run build` produces a Next.js standalone output; `poweredByHeader` disabled. | build |
| DEP-2 | The Dockerfile builds a multi-stage image (ARM64 supported via buildx), runs as a non-root user, listens on port 3000. | docker build |
| DEP-3 | The container needs only the env vars in §3. | review |
| DEP-6 | CI (`.github/workflows/image.yml`) publishes the image `ghcr.io/csharpforge/vibevoice` (tags: commit id and `latest`) after the checks pass. The image carries no secrets (they stay in the server's environment). | CI |
| DEP-4 | `GET /api/health` answers `{ "ok": true }` without touching configuration; the compose healthcheck uses it. | A |
| DEP-5 | Requests for `natuvella.com` that bypass Cloudflare MUST be refused at the proxy (zone-level Authenticated Origin Pulls, the server setup notes), so the rate limit in TOK-10 cannot be skipped. | manual (see GAP-11) |

## 10. Known gaps (spec vs. current implementation)

These are requirements above that the implementation does not (fully) meet; they are tracked, not hidden.

| ID | Gap | Affects |
|----|-----|---------|
| GAP-1 | ~~Room key in the query string~~ — fixed: the key now lives in the URL fragment (`#key=`). | PRV-7, HOME-3 |
| GAP-2 | ~~No rate limiting on `/api/livekit-token` or `/api/rooms`.~~ — fixed: Cloudflare rate-limiting rule, 20 requests per 10 s per IP, then blocked for 10 s (server setup notes). | TOK-10 |
| GAP-3 | ~~500 responses return raw `error.message`~~ — fixed: generic "Unable to create room token."; details go to the server log only. | CFG-4, TOK-9 |
| GAP-4 | ~~`joinUrl` origin trusts `x-forwarded-host` / `x-forwarded-proto` from the request.~~ — fixed: `/api/rooms` returns only id and key; the home page builds the link from its own origin. | ROOM-6 |
| GAP-5 | ~~Dockerfile copies a missing `/app/public`~~ — fixed: `npm run build` (prebuild) creates `public/rnnoise/`, so the folder exists in the image build. | DEP-2 |
| GAP-6 | No end-to-end media encryption; LiveKit server can see media. Now stated in the README, the privacy notice and the home page. Accepted: the operator runs both the app and LiveKit (decision 2026-12-15). | PRV |
| GAP-7 | ~~No moderation~~ — fixed: host controls (§8.4). Guests still have full publish rights while in the room. | TOK-6 |
| GAP-8 | ~~500 responses lack `Cache-Control: no-store`~~ — fixed. | TOK-9 |
| GAP-9 | ~~No security headers~~ — fixed in `proxy.ts` (CSP) and `next.config.ts` (X-Frame-Options, X-Content-Type-Options, Referrer-Policy `no-referrer`, Permissions-Policy). | PRV-7 |
| GAP-10 | ~~`npm start` runs `next start`~~ — fixed: it copies `public/` and `.next/static/` into the standalone output and runs `node .next/standalone/server.js`. | DEP-1 |

| GAP-11 | The origin answered `natuvella.com` directly on its public IP (checked 2026-12-15), bypassing Cloudflare and its rate limit. Fix on the server: the server setup notes. Open until done there. | DEP-5, TOK-10 |

## 11. Test report (2026-12-26)

Environment: production build (`npm start` layout), LiveKit OSS v1.13.11 in Docker (`--dev`), Chrome on Linux
(listen-only) in a call with headless Chrome using fake microphone and screen devices.

| Check | Result |
|-------|--------|
| lint, `tsc --noEmit`, build, `npm test` (149 tests) | pass |
| LIVE-11, LIVE-10 | pass: five controls in one row at 360, 390, 693, 1280 and 1440 px; the menu closes on Escape and fits at 360x640 and 844x390 |
| LIVE-9 | pass: switched off and on with a live microphone, no error shown |
| LIVE-1b, LIVE-4 | pass: tiles light up while speaking; the stream sound button silences only the shared screen |
| LIVE-12 | pass: 12 messages counted on the Chat button while People was shown, cleared on opening |
| CHAT-5, CHAT-7 | pass: `https` address linked, `<b>` and `javascript:` left as text; a reader who scrolled up kept their place and got "New messages" |
| MOD-2, LIVE-8 | pass: lock from the People list shows "Room locked" for both; Invite shows "Link copied" |

Not covered: real phones, Safari and Firefox.

## 12. Test report (2026-12-16)

Environment: Node 26, Next.js 16.4.6 (`next dev`), LiveKit OSS v1.13.11 in Docker (`--dev`), Chrome on Linux
with two tabs (host and guest, both listen-only because this Chrome has no microphone permission for the
site). Microphone and speaker switching ran in headless Chrome (same machine) with Chrome's fake audio
devices, driven over the DevTools protocol.

| Check | Result |
|-------|--------|
| `npm run lint`, `tsc --noEmit`, `npm run build` | pass |
| `npm test` (vitest, 85 tests, including the API routes with LiveKit's server API mocked) | pass |
| GAP-10 | pass — `npm start` serves pages, `/_next/static`, `/rnnoise/*` and the token API |
| MOD-1 | pass — "Open room as host" carries `&host=`; "Copy link with key" does not |
| MOD-2 | pass — crown on the host in both tabs; lock button, Mute (disabled, guest mic off) and Remove only in the host's tab |
| MOD-4 | pass — Lock shows "Room locked" in both tabs; Unlock clears it in both |
| TOK-12 | pass — while locked: a token request without a previous token gets 403 "This room is locked…"; the guest's reload gets back in as the same person (still 2 people) |
| MOD-3 | pass — a forged host key gets 403 "Only the host can do that." |
| MOD-5 | pass — Remove (after "Remove?") drops the guest, who sees "The host removed you from this room." with the session cleared; joining again while locked is refused; after Unlock they join as a new participant |
| JOIN-5 + host | pass — the host's reload keeps the host controls |
| CHAT-6 | pass — 5 quick messages go out, the 6th stays in the input with the warning and the host received exactly 5; a second later it sends and the warning clears (cleared after a fix in this run) |
| LIVE-10 | pass — without permission the menu offers only "System default" with "Allow the microphone to choose a device." (blank entries hidden after a fix in this run); with fake devices it lists Fake Audio Input 1/2 and Output 1/2, switching the mic gets the chosen device with noise cancellation still on, and the speaker switches without error |

## 13. Test report (2026-12-15)

Environment: Node 24, Next.js 16.4.6 (`next dev` for the in-room checks, `next build` for the build),
LiveKit OSS v1.13.11 in Docker (`--dev`), Chrome on Linux with two tabs (Alice and Bob) joined listen-only.
`getDisplayMedia` was stubbed in the page for the screen-share cases (cancelled picker, a failure,
and a canvas stream standing in for a real screen). Media and data went through the real LiveKit.

| Check | Result |
|-------|--------|
| `npm run lint`, `tsc --noEmit` | pass |
| `npm test` (vitest, 53 tests) | pass |
| `npm run build` | pass |
| ROOM-1, ROOM-6 | pass — `POST /api/rooms` with a forged `x-forwarded-host` returns only `{ roomId, roomKey }`; `GET` → 405 |
| ROOM-3, HOME-2/2a/3 | pass in Chrome — the link shown is `http://localhost:3000/room/<id>`, built from the page's own origin; "Open room" carries `#key=` |
| DEP-4 | pass — `GET /api/health` → `{"ok":true}` |
| LIVE-2, JOIN-1/2 | pass — both tabs list both people with "(you)" on self |
| CHAT-1/4 | pass — messages delivered both ways; the input clears after a send |
| LIVE-4 | pass — cancelled picker: no message, no unhandled rejection; failure: "Couldn't start screen sharing. Try again." and the call goes on; success: Bob's tab plays the 1280×720 share and the earlier message clears |
| LIVE-6, CHAT-4 | pass — after Leave and Join again, Alice's chat is empty and her notice is gone; Bob, who stayed, keeps his history; Bob's list drops to 1 and the stage empties while Alice is away |
| LIVE-1b | pass — deafen toggles `aria-pressed`, per-person volume slider present |
| JOIN-5 | pass — a reload puts Alice straight back in the room |
| DEP-5 / GAP-11 | open — the origin still answers `natuvella.com` directly; needs the server setup notes on the server |

Unit tests added in this run (each failed against the previous `room-shell.tsx`): a cancelled screen
picker shows nothing; a failed share says so and a later success clears it; an unsent message stays in
the input with "Message not sent. Try again."; chat is gone after leaving and joining again.

Code layout after this run: `components/room-shell.tsx` keeps the connection, reconnect, microphone and
screen-share logic; `components/room/` holds the presentational parts (top bar, join card and mic
dialog, people, call controls, chat, reconnect banner, screen viewer) and two hooks, `useRemoteAudio`
(voices, volumes, deafen, stream sound) and `useMicPermission`.

## 14. Earlier test report (2026-11-26)

Kept for history; several failures listed here were fixed since (see §10).

Environment: Node 22.22.1, Next.js 16.2.9, production build served on localhost:3100 with dummy
LiveKit credentials. **No LiveKit server was available**, so everything marked "M" is untested.

| Check | Result |
|-------|--------|
| `npm run lint` | pass |
| `tsc --noEmit` | pass |
| `npm test` (vitest, 7 tests) | pass — covers NAME-1..3, TOK-2/3/5/6, HOME-2/3, JOIN-1/3 |
| `npm run build` | pass |
| ROOM-1..4 | pass (id 12 chars, key 24 chars, distinct each call, `joinUrl` has no key) |
| ROOM-6 | **fail** — forged `x-forwarded-host: evil.example` produced `http://evil.example/room/...` (GAP-4) |
| TOK-1..4 | pass — all 11 negative cases returned 400 (bad JSON, missing field, short id, `../` id, short key, blank/43-char/numeric name, array/null body); 42-char name accepted; GET → 405 |
| TOK-5/6 | pass — JWT scoped to derived room, name normalised to "Ada L", ttl 3600, no admin/record grants |
| TOK-7/8 | pass — unique identity per token; wrong key yields a different room name |
| TOK-9 / CFG-4 | **fail** — missing `APP_SECRET` returns 500 `Missing required environment variable: APP_SECRET` (GAP-3, GAP-8) |
| TOK-10 | **fail** — 60 rapid requests all returned 200 (GAP-2) |
| PRV-6 | pass for 200 responses (`no-store`) |
| PRV-5 | pass — in Chrome the only requests were to localhost and the configured LiveKit host |
| PRV-7 / HOME-3 | **fail** — room URL is `/room/<id>?key=<key>` (GAP-1) |
| HOME-1..2, JOIN-1..2 | pass in Chrome — Create tab default, link and key shown separately, key pre-filled on room page |
| JOIN-3 | pass — with LiveKit unreachable the form stays and shows "could not establish signal connection…" (message is cryptic; consider friendlier text) |
| DEP-1 | pass (standalone output produced) |
| DEP-2 | **fail** — `docker build` stops at `COPY --from=builder /app/public` (GAP-5) |
| HOME-4/5, CHAT-5, LIVE-*, CHAT-1..4 | not tested in the first run — see the follow-up run below |

### Follow-up run: in-room features (local LiveKit v1.13.11, two Chrome tabs)

Chrome had no microphone or screen picker, so `getUserMedia` / `getDisplayMedia` were stubbed
(oscillator tone, canvas video); WebRTC through LiveKit was real.

| Check | Result |
|-------|--------|
| LIVE-1, LIVE-2 | pass — both tabs list both participants, "(you)" marker correct |
| CHAT-1, CHAT-4 | pass — messages delivered both ways, own shown as "You" |
| CHAT-5 | pass — `<b>` / `<img onerror>` rendered as literal text, no script ran |
| LIVE-3 | pass — mute/unmute toggles label and style |
| LIVE-4 | pass — Bob received and played Alice's 640x360 screen share |
| LIVE-5 | **fail, now fixed (BUG-1)** — see below |
| LIVE-6, LIVE-7, CHAT-2/3, HOME-4/5 | not tested |

**BUG-1 (fixed):** a participant who joined a room that already had people heard none of them.
`TrackSubscribed` fires for already-published tracks while `room.connect()` is still pending, but
the `<audio>` container only existed in the connected view, so the attach was silently skipped.
Fix: the container is rendered in both views at a stable position
([components/room-shell.tsx](../components/room-shell.tsx)). Regression test:
[components/room-shell.audio.test.tsx](../components/room-shell.audio.test.tsx) — it failed before
the fix (0 audio elements) and passes after. Not yet redeployed to the server.

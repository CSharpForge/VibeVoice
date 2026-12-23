# Natuvella

Private, ephemeral voice rooms for a self-hosted LiveKit OSS deployment.

## Privacy Model

- No accounts.
- No database.
- No stored rooms.
- No stored text messages.
- No audio, screen-share, or call recording in the app.
- Text chat is sent through LiveKit data packets and only lives in connected browser memory.
- No cookies. The only browser storage is a `sessionStorage` entry (display name, room key, listen-only flag, and the last LiveKit token) that lets a reload rejoin the room as the same person; it is erased on leaving and discarded when the tab closes.
- Moderation without accounts: the first person to join a room becomes its host, and can lock the room, mute someone's microphone and remove someone, through `POST /api/moderate`, which uses LiveKit's server API. The host proves who they are with their LiveKit token; there is no host key or host link. When the host leaves, whoever has been in the room the longest takes over after a 10-second grace period (so a host who reloads the page keeps the role). The host, the lock and the list of removed participant ids live in the LiveKit room's metadata, in LiveKit's memory, and vanish with the room.
- The home page shows how many rooms are open and how many people are in them right now, from `GET /api/stats`. The numbers come from LiveKit's in-memory room list (read at most every 5 seconds and shared by all visitors) and are never stored; no room names, ids or people are shown.
- Calls are encrypted in transit but not end-to-end encrypted: the LiveKit server can technically access media while relaying it.
- The room key is sent to the app only in the token request body (never in the URL the server sees); it is used to derive the private room name and is not stored or logged.

A public notice lives at `/privacy` and the terms of use at `/terms`. Both name who runs the site: if you host your own copy, change `lib/operator.ts` and review both texts. `PRIVACY_CONTACT` (an email address) in the app's environment replaces the contact address. The reverse proxy's default logrotate keeps access logs about 5 weeks and error logs about 10 weeks, which is what the notice states (change the notice if you change that); LiveKit logs at `warn` and container logs are size-capped.

The app still depends on your infrastructure. Disable or minimize ingress, proxy, and LiveKit logs if IP addresses and timestamps are also considered sensitive in your threat model.

## Required Services

Run LiveKit OSS separately on your infrastructure. This app only creates short-lived room tokens and connects browsers to your LiveKit server.

Do not use LiveKit Cloud for this project if the requirement is that no data or metadata leaves your servers. Also make sure your LiveKit deployment uses your own ICE/STUN/TURN configuration. Avoid public STUN services such as Google STUN, and prefer LiveKit's self-hosted TURN setup or your own coturn instance.

The web app's own code does not load remote fonts, CDNs, analytics, or third-party runtime assets. The production site is proxied by Cloudflare, which injects its Web Analytics beacon (`static.cloudflareinsights.com`, reporting to `/cdn-cgi/rum` on the same domain; not injected for EU visitors). The beacon strips the query string and the `#` fragment before sending, so room keys never reach it, but the room id in `/room/<roomId>` does. Cloudflare also terminates TLS for `natuvella.com`, so it sees the token request body, room key included. Both are disclosed on `/privacy`; media and chat go to `lk.natuvella.com` directly and never through Cloudflare.

## Environment

Copy `.env.example` to `.env.local` for local development and set:

- `APP_SECRET`
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `LIVEKIT_API_URL` (optional): where the app server calls LiveKit's server API for moderation, the room lock and the home page's live count. Defaults to `LIVEKIT_URL` with `wss://` turned into `https://`. If it cannot be reached, joining still works but rooms cannot be locked and the live count is hidden.

## Development

```bash
npm install
npm run dev
```

To run a production build locally, `npm run build` then `npm start`. `npm start` copies `public/` and `.next/static/` into the standalone output and runs `node .next/standalone/server.js`, as the Next.js docs describe for `output: "standalone"`.

## ARM64 Docker Build

```bash
docker buildx build --platform linux/arm64 -t vibevoice:arm64 .
```

Run the image with the required environment variables and expose port `3000`.

## License

[MIT](LICENSE). Free and open source.

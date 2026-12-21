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

A public notice lives at `/privacy`. Set `PRIVACY_CONTACT` (an email address) in `/opt/vibevoice/.env` on the server to show a contact line on it. Nginx Proxy Manager's default logrotate keeps access logs about 5 weeks and error logs about 10 weeks, which is what the notice states (change the notice if you change that); LiveKit logs at `warn` and container logs are size-capped in `deploy/compose.yml`.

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

## Server setup that `deploy/deploy.sh` does not do

`deploy/deploy.sh` uses the shared deploy script of CSharpForge/app-deploy (checked out at `~/Desktop/Projects/app-deploy`; settings in `deploy/app.conf`). It runs lint, typecheck and unit tests, pushes the commit, waits for GitHub Actions (`.github/workflows/image.yml`) to build `ghcr.io/csharpforge/vibevoice:<commit>` and `:latest`, copies `compose.yml` and `livekit.yaml` to `/opt/vibevoice`, starts the image of that commit (restarting LiveKit when `livekit.yaml` changed), waits until it is healthy (going back to the previous release if not) and checks `https://natuvella.com/api/health`. `deploy/deploy.sh --rollback` switches back to the previous release, `--status` shows what runs. The server needs a one-time `docker login ghcr.io -u CSharpForge` with a classic personal access token with `read:packages` (GitHub's registry does not accept fine-grained tokens). These steps live only on the server, so repeat them on a new machine (all as root, on the Docker host).

**0. Secrets.** Create `/opt/vibevoice/.env` (mode 600) once with `APP_SECRET`, `LK_API_KEY` and `LK_API_SECRET`, for example `printf 'APP_SECRET=%s\nLK_API_KEY=%s\nLK_API_SECRET=%s\n' "$(openssl rand -hex 32)" "API$(openssl rand -hex 6)" "$(openssl rand -hex 32)"`. The deploy script adds `IMAGE_TAG` and `PREVIOUS_IMAGE_TAG` to the same file and leaves the other lines alone.

**1. UDP receive buffer.** LiveKit asks for a 5 MB UDP buffer; Linux defaults to about 0.2 MB and LiveKit logs "UDP receive buffer is too small".

```bash
printf '# LiveKit recommends a 5 MB UDP receive buffer\nnet.core.rmem_max=5000000\n' > /etc/sysctl.d/99-livekit.conf
sysctl --system
```

**2. Certificate for TURN/TLS.** Add these to `/opt/vibevoice/.env` (never committed). Only the one certificate named here is mounted into LiveKit; other domains' keys stay hidden.

```
NPM_LETSENCRYPT_DIR=<folder NPM mounts at /etc/letsencrypt>
NPM_CERT_ID=<lk.natuvella.com folder under live/, e.g. npm-8>
```

Find the folder with `openssl x509 -in <dir>/live/npm-N/fullchain.pem -noout -ext subjectAltName`, and use the same `npm-N` in the `turn:` paths of `deploy/livekit.yaml`. Without these two lines the compose file mounts an empty placeholder and TURN/TLS has no certificate.

**3. Router/firewall.** Forward `3478/udp` and `5349/tcp` to the server (media ports 7881/tcp and 7882/udp as before).

**4. After each certificate renewal** (about every 60 days) LiveKit must be restarted, because it reads the certificate only at startup:

```bash
cd /opt/vibevoice && docker compose restart livekit
```

**5. Rate limit in Cloudflare.** `natuvella.com` is proxied by Cloudflare, which limits the two API routes per visitor IP so nobody can mint unlimited rooms and tokens (and so free TURN relay). In the dashboard: **Security rules** → **Create rule** → **Rate limiting rules** ([docs](https://developers.cloudflare.com/waf/rate-limiting-rules/create-zone-dashboard/)), then:

- Rule name: `API rate limit`
- Expression (**Edit expression**): `(http.request.uri.path in {"/api/rooms" "/api/livekit-token" "/api/moderate"})`
- With the same characteristics: **IP**
- When rate exceeds: **20** requests per **10 seconds**
- Then take action: **Block**, duration **10 seconds**

The free plan allows one such rule, with a fixed 10-second period and block. 20 leaves room for a full reconnect burst (about 6 token requests in the first 10 s after a drop) and several people behind one IP. The room page turns the resulting 429 into "Too many attempts. Wait a few seconds and try again."

**6. Only accept natuvella.com traffic that comes through Cloudflare.** The rate limit in step 5 (and Cloudflare's other protections) only applies to requests that go through Cloudflare. The router forwards 443 to Nginx Proxy Manager for `lk.natuvella.com`, so anyone who sends `Host: natuvella.com` straight to the public IP reaches the app directly (`curl --resolve natuvella.com:443:<public IP> https://natuvella.com/` answers 200). Cloudflare's recommended fix is zone-level [Authenticated Origin Pulls](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/) (mTLS) with your own certificate: Cloudflare presents a client certificate that only your zone has, and nginx refuses connections without it. (Allowlisting Cloudflare's IP ranges is weaker: it [also admits other Cloudflare customers](https://developers.cloudflare.com/fundamentals/security/protect-your-origin-server/).) `lk.natuvella.com` is DNS-only, so it is unaffected.

1. Check that **SSL/TLS** → **Overview** is set to **Full** or **Full (strict)**. AOP needs one of them.
2. Create a CA used only for this, plus a client (leaf) certificate it signs. Cloudflare rejects an uploaded CA, and the leaf needs `basicConstraints=CA:FALSE`:

   ```bash
   openssl req -x509 -newkey rsa:2048 -nodes -days 1826 -subj "/CN=natuvella origin-pull CA" -keyout aop-ca.key -out aop-ca.crt
   openssl req -newkey rsa:2048 -nodes -subj "/CN=natuvella origin-pull" -keyout aop-leaf.key -out aop-leaf.csr
   printf 'basicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=clientAuth\n' > aop-leaf.ext
   openssl x509 -req -in aop-leaf.csr -CA aop-ca.crt -CAkey aop-ca.key -CAcreateserial -days 730 -extfile aop-leaf.ext -out aop-leaf.crt
   ```

3. In Cloudflare: **SSL/TLS** → **Origin Server** → **Authenticated Origin Pulls** → **Zone-level** → **Upload certificate**, and paste `aop-leaf.crt` and `aop-leaf.key`.
4. Copy `aop-ca.crt` (only the CA certificate, never a key) into a folder NPM's container can read, such as its `/data` volume, for example `/data/custom_ssl/cloudflare-aop-ca.crt`. In NPM, edit the `natuvella.com` proxy host → **Advanced** → **Custom Nginx Configuration**:

   ```nginx
   ssl_client_certificate /data/custom_ssl/cloudflare-aop-ca.crt;
   ssl_verify_client optional;
   ```

5. Turn the **Zone-level** toggle **On** in Cloudflare and check that the site still loads.
6. Change `optional` to `on` in NPM. Then the `curl --resolve` command above must fail while `https://natuvella.com` still works.
7. The leaf expires after 730 days. Cloudflare emails 30 and 14 days before; upload a renewed leaf then. Keep `aop-ca.key` offline.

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

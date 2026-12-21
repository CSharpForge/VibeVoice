import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What Natuvella processes, what it keeps, and what it does not.",
  alternates: { canonical: "/privacy" },
  openGraph: { url: "/privacy", title: "Privacy notice · Natuvella" },
};

// Read at request time so the operator can set it without rebuilding.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const contact = process.env.PRIVACY_CONTACT?.trim();

  return (
    <main className="app-shell">
      <article className="legal">
        <Link className="legal-back" href="/">
          ← Back to Natuvella
        </Link>
        <h1>Privacy notice</h1>
        <p className="note">
          Natuvella is built to keep as little as possible. This page says
          plainly what that means, including the parts that are not zero.
        </p>

        <h2>What we do not keep</h2>
        <ul>
          <li>No accounts, passwords or profiles.</li>
          <li>No database. Rooms and participants are not stored.</li>
          <li>
            No recordings of audio, video or screen sharing, and no saved chat.
            Text chat exists only in the memory of the browsers connected to the
            room and disappears when they leave or reload.
          </li>
          <li>
            No cookies, advertising, tracking across sites, or third-party
            fonts. The only thing stored in your browser is the session storage
            entry described below. The website is delivered through Cloudflare,
            which also adds a small performance-measurement script; both are
            described under &ldquo;Cloudflare&rdquo; below.
          </li>
        </ul>

        <h2>What is processed while you are in a room</h2>
        <ul>
          <li>
            Your display name (the one you type, or a random one if you leave
            it empty), your microphone audio, and any screen share or chat you
            send. These are relayed live to the other people in the room by our
            own LiveKit server and are not written to disk. Everyone in the room
            can see the names of the others and who is currently speaking.
          </li>
          <li>
            So that reloading the page puts you back in the room, your browser
            keeps your display name, the room key and the short-lived access
            token of your last join in this tab&apos;s session storage. It stays on your device, is cleared
            when you leave the room or close the tab, and is only ever sent to
            us in the request to join.
          </li>
          <li>
            The first person to join a room is its host and can lock the room,
            mute someone&apos;s microphone and remove someone; if they leave,
            whoever has been in the room the longest takes over. Everyone in
            the room can see who the host is. Who the host is (by their random
            participant id, not by name), whether the room is locked, and which
            participants were removed (by their random participant id, not by
            name), is kept in the media server&apos;s memory only while the
            room is in use and disappears when the last person leaves.
          </li>
          <li>
            The microphone and speaker you choose are remembered only in this
            tab&apos;s memory and are not sent anywhere.
          </li>
          <li>
            Noise filtering of your microphone runs on your own device, before
            the audio is sent.
          </li>
          <li>
            Calls are encrypted in transit, but they are not end-to-end
            encrypted: the server that relays them can technically access the
            media while it passes through.
          </li>
          <li>
            Your room key travels in the part of the link after the{" "}
            <code>#</code>, which your browser never sends to the server, so it
            does not appear in the address the server sees or in its logs.
            Joining sends the key to us once in the request for a short-lived
            access token (and again each time you reload and rejoin). We use it
            only to work out which room you are entering, and we do not store
            or log it.
          </li>
        </ul>

        <h2>What servers may log</h2>
        <p>
          Like any web service, the web server, reverse proxy and media server
          can write technical logs containing your IP address, the time of the
          request, the address requested (which includes the room id, but not
          the room key) and basic connection errors. We use them only for security and
          troubleshooting. Web server access logs are rotated automatically and
          kept for roughly five weeks, and error logs for roughly ten weeks;
          media server logs are limited to warnings and errors and are
          discarded much sooner. They do not contain call content, chat text or
          room keys.
        </p>

        <h2>Cloudflare</h2>
        <p>
          The website itself (the pages you load and the requests to create a
          room or to join one) is delivered through{" "}
          <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a>,
          which protects it from abuse and limits how many requests one IP
          address can make. Cloudflare decrypts this traffic to pass it on, so
          it processes your IP address, browser details and the requests you
          make. That includes the room key inside the request to join, although
          it is not in any address. Your voice, screen share, chat and the
          connection to the media server do not go through Cloudflare.
        </p>
        <p>
          Cloudflare also adds its Web Analytics script, loaded from{" "}
          <code>static.cloudflareinsights.com</code>, to the pages. It measures
          how fast pages load and reports the address of the page with
          everything after <code>?</code> or <code>#</code> removed, so it can
          include a room id but never the room key. It uses no cookies or other
          browser storage and does not follow you across sites. Cloudflare does
          not add it for visitors from the EU. Cloudflare keeps the detailed
          measurements for seven days and then only a reduced summary.
        </p>

        <h2>Who runs it</h2>
        <p>
          The application and the media server run on infrastructure operated by
          the site owner. Apart from Cloudflare, described above, no third-party
          service is used, and no third-party media, signalling or STUN/TURN
          service at all, so call data and call connection metadata are not
          sent to other companies. The hosting provider of the server can see
          network-level traffic metadata, as with any hosted service.
        </p>

        <h2>Your rights and contact</h2>
        <p>
          Because nothing is tied to an account, we generally cannot look up or
          delete data about a particular person. If you believe a server log
          contains your data, or you have a question about this notice, contact
          the operator
          {contact ? (
            <>
              : <a href={`mailto:${contact}`}>{contact}</a>
            </>
          ) : (
            "."
          )}
        </p>

        <p className="note">
          If this notice changes, the updated version will be published on this
          page.
        </p>
      </article>
    </main>
  );
}

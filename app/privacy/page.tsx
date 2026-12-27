import type { Metadata } from "next";
import Link from "next/link";

import { contactAddress, MAILBOX_HOST, OPERATOR, OPERATOR_COUNTRY } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What Natuvella processes, what it keeps, and what it does not.",
  alternates: { canonical: "/privacy" },
  openGraph: { url: "/privacy", title: "Privacy notice · Natuvella" },
};

// Read at request time so the operator can set it without rebuilding.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const contact = contactAddress();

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

        <p className="note">Last updated: December 27, 2026</p>

        <h2>Who we are</h2>
        <p>
          Natuvella is run by {OPERATOR}, based in {OPERATOR_COUNTRY}. We decide
          how and why the data described here is used, which makes us the
          &ldquo;controller&rdquo; under EU and UK law. You can reach us at{" "}
          <a href={`mailto:${contact}`}>{contact}</a>.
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
          not add it for visitors from the EU, the EEA, the UK and Switzerland. Cloudflare keeps the detailed
          measurements for seven days and then only a reduced summary.
        </p>

        <h2>Who else is involved</h2>
        <p>
          The application and the media server run on our own server. Apart from
          Cloudflare, described above, no third-party service is used to run
          them, and no third-party media, signalling or STUN/TURN service at
          all, so call data and call connection metadata are not sent to other
          companies. As with any website, internet providers on the way can see
          network-level traffic metadata.
        </p>
        <p>
          If you email us, {MAILBOX_HOST} hosts our mailbox, so it stores your
          message.
        </p>

        <h2>Our legal grounds (EU, EEA and UK)</h2>
        <ul>
          <li>
            <strong>Contract:</strong> to provide the room you create or join,
            under our <Link href="/terms">terms of use</Link>.
          </li>
          <li>
            <strong>Legitimate interests:</strong> to keep the service secure,
            prevent abuse, fix faults and see overall how pages perform.
          </li>
          <li>
            <strong>Legal obligation:</strong> when a law requires us to keep or
            disclose information.
          </li>
        </ul>
        <p>
          We do not rely on your consent for anything on this page. If we ever
          ask for it, you can withdraw your consent at any time by writing to us.
          That does not affect what we did before. We make no automated decisions
          about you that have legal or similarly significant effects.
        </p>

        <h2>Where data is processed</h2>
        <p>
          Our server is in {OPERATOR_COUNTRY}, and Cloudflare and{" "}
          {MAILBOX_HOST} may process data in other countries. If you live in the
          EU, the EEA, the UK or Switzerland, these countries may protect
          personal data less strictly than your own.
        </p>

        <h2>Your rights</h2>
        <p>
          Wherever you live, you can ask for a copy of your personal data, ask us
          to correct it, delete it, pause using it or send it to you in a common
          file format, and object to how we use it. Write to{" "}
          <a href={`mailto:${contact}`}>{contact}</a>. We reply within one month,
          free of charge, and if we turn a request down we tell you why. Because
          nothing is tied to an account, we usually cannot tell which log entries
          are yours unless you give us details such as your IP address and the
          time. If you email us, we keep the email for as long as we need it to
          deal with your request.
        </p>
        <p>
          You can also complain to the data protection authority where you live
          or work: the{" "}
          <a href="https://www.edpb.europa.eu/about-edpb/about-edpb/members_en">
            EDPB lists the authorities
          </a>{" "}
          in the EU and EEA, and in the UK it is the ICO. In the US you can
          contact your state attorney general.
        </p>

        <h2>Do Not Track and Global Privacy Control</h2>
        <p>
          We do not track you across other websites, do not let other companies
          do so through Natuvella, and do not sell or share personal data. So the
          site works the same whether or not your browser sends these signals.
        </p>

        <h2>Children</h2>
        <p>
          Natuvella is not directed to children under 16, and we do not knowingly
          collect personal data from them. If you believe a child has given us
          personal data, contact us and we will delete it.
        </p>

        <h2>Changes</h2>
        <p>
          When this notice changes, we publish the new version here and update the
          date at the top.
        </p>
      </article>
    </main>
  );
}

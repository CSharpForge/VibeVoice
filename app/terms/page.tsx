import type { Metadata } from "next";
import Link from "next/link";

import { contactAddress, OPERATOR, OPERATOR_COUNTRY, REPO_URL } from "@/lib/operator";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using Natuvella, and what you can expect from it.",
  alternates: { canonical: "/terms" },
  openGraph: { url: "/terms", title: "Terms of use · Natuvella" },
};

// Read at request time so the operator can set the contact without rebuilding.
export const dynamic = "force-dynamic";

export default function TermsPage() {
  const contact = contactAddress();

  return (
    <main className="app-shell">
      <article className="legal">
        <Link className="legal-back" href="/">
          ← Back to Natuvella
        </Link>
        <h1>Terms of use</h1>
        <p className="note">Last updated: December 27, 2026</p>

        <h2>Who we are</h2>
        <p>
          Natuvella is run by {OPERATOR}, based in {OPERATOR_COUNTRY}. By
          creating or joining a room you accept these terms. You can reach us at{" "}
          <a href={`mailto:${contact}`}>{contact}</a>.
        </p>

        <h2>What Natuvella is</h2>
        <p>
          Voice rooms with chat and screen sharing that work in your browser,
          without an account. Natuvella is free: there is nothing to pay.
          Anyone who has a room&apos;s link can join it while the room is not
          locked. Rooms and what is said in them are not stored; the{" "}
          <Link href="/privacy">privacy notice</Link> has the details.
        </p>
        <p>
          <strong>Natuvella cannot reach emergency services.</strong> Use a phone
          to call them.
        </p>

        <h2>Using it fairly</h2>
        <p>Natuvella is not meant for children under 16. You must not use it to:</p>
        <ul>
          <li>break the law or the rights of others,</li>
          <li>share illegal content, or threaten or harass people,</li>
          <li>record people without the consent the law requires,</li>
          <li>disturb or overload the service, or get around its limits.</li>
        </ul>

        <h2>Who keeps order</h2>
        <p>
          The first person in a room is its host and can lock the room, mute a
          microphone and remove someone. We do not listen to, record or check
          what happens in rooms. If these terms are seriously broken or the law
          requires it, we can close a room or block access to the service.
        </p>

        <h2>Reporting a problem</h2>
        <p>
          If you believe Natuvella is being used illegally or against these
          terms, write to <a href={`mailto:${contact}`}>{contact}</a>. Describe
          what happened, when and in which room, and why you think it is wrong.
          We will review it and tell you what we decided and why. Because nothing
          is recorded, we can only act on what you send us or what is still
          happening. If we blocked you and you disagree, write to the same
          address and we will look at it again.
        </p>

        <h2>Who owns what</h2>
        <p>
          What you say, show or write in a room stays yours. We only pass it on to
          the people in the room. The code of Natuvella is open source under the{" "}
          <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT License</a>, which says
          what you may do with it. The rest of this site belongs to {OPERATOR} or
          its licensors.
        </p>

        <h2>What we do not promise</h2>
        <p>
          Natuvella is offered as it is. We do not promise that it is always
          available or free of faults. Nothing in these terms limits liability
          that the law does not allow us to limit, such as liability for intent,
          gross negligence, fraud, death or personal injury. If you are a
          consumer, you keep all the rights that the mandatory laws of the
          country or state where you live give you.
        </p>

        <h2>Changes</h2>
        <p>
          We can change these terms, for example when Natuvella or the law
          changes. We then publish the new version here and update the date at the
          top. It applies to rooms you create or join after that. If you do not
          agree with it, please do not create or join rooms. There are no accounts,
          so we cannot tell you about a change by email.
        </p>
      </article>
    </main>
  );
}

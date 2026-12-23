import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

// Replaces the built-in page, whose inline styles the content policy refuses.
export default function NotFound() {
  return (
    <main className="app-shell">
      <article className="legal">
        <h1>Page not found</h1>
        <p>There is nothing at this address. If you were given a room link, check that you copied all of it.</p>
        <Link className="legal-back" href="/">
          ← Back to Natuvella
        </Link>
      </article>
    </main>
  );
}

import { HomeShell } from "@/components/home-shell";

// Structured data for search engines, rendered as recommended in Next's JSON-LD guide.
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Natuvella",
  url: "https://natuvella.com/",
  applicationCategory: "CommunicationApplication",
  operatingSystem: "Any (web browser)",
  description:
    "Private voice rooms with chat and screen sharing that leave nothing behind: no accounts, no database, no room history.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <HomeShell />
    </>
  );
}

import type { Metadata, Viewport } from "next";

import "./globals.css";

const description =
  "Private voice rooms with chat and screen sharing that leave nothing behind: no accounts, no database, no room history. Calls are encrypted in transit.";

// SEO: absolute URLs, canonical links and social previews resolve against this address.
// The share image is app/opengraph-image.png (Next adds its og:image tags).
export const metadata: Metadata = {
  metadataBase: new URL("https://natuvella.com"),
  title: {
    default: "Natuvella: private voice rooms with no memory",
    template: "%s · Natuvella",
  },
  description,
  applicationName: "Natuvella",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Natuvella",
    url: "/",
    title: "Natuvella: private voice rooms with no memory",
    description,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Natuvella: private voice rooms with no memory",
    description,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark",
  themeColor: "#07090f",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { NextConfig } from "next";

// The Content-Security-Policy is sent by proxy.ts (it needs a runtime setting).
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  // The app needs the mic and screen capture for itself; nothing else.
  {
    key: "Permissions-Policy",
    value:
      "microphone=(self), display-capture=(self), camera=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

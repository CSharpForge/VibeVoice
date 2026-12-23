// The Content-Security-Policy of every page. Sent by proxy.ts, not next.config.ts: the LiveKit address is a
// runtime setting, and headers in next.config.ts are fixed when the image is built.
//
// - Next.js emits inline bootstrap scripts, so script-src needs 'unsafe-inline' (a nonce-based policy would
//   force every page to be dynamic). 'wasm-unsafe-eval' lets the RNNoise noise filter run its WebAssembly (it
//   does not allow eval()).
// - static.cloudflareinsights.com is Cloudflare's RUM beacon, which Cloudflare injects on the proxied site
//   (enabled 2026-12-09, EU excluded). It reports to this site's own /cdn-cgi/rum.
export function contentPolicy(livekitUrl: string | undefined, isDev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com${isDev ? " 'unsafe-eval'" : ""}`,
    // Development tools put their styles in the page; the built app does not.
    `style-src 'self'${isDev ? " 'unsafe-inline'" : ""}`,
    "img-src 'self' data: blob:",
    "media-src 'self' blob: mediastream:",
    ["connect-src 'self'", ...livekitOrigins(livekitUrl)].join(" "),
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

// The call uses a WebSocket; the LiveKit client checks a refused join over HTTP on the same host.
function livekitOrigins(livekitUrl: string | undefined): string[] {
  const match = /^ws(s?):\/\/([a-z0-9.-]+(?::\d+)?)(?:\/\S*)?$/i.exec(livekitUrl?.trim() ?? "");
  return match ? [`ws${match[1]}://${match[2]}`, `http${match[1]}://${match[2]}`] : [];
}

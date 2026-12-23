import { describe, expect, it } from "vitest";

import { contentPolicy } from "./content-policy";

function directive(policy: string, name: string) {
  return policy.split("; ").find((part) => part.startsWith(`${name} `));
}

describe("contentPolicy (PRV-10)", () => {
  it("lets the browser reach this site and the configured LiveKit server only", () => {
    expect(directive(contentPolicy("wss://lk.example"), "connect-src")).toBe(
      "connect-src 'self' wss://lk.example https://lk.example",
    );
  });

  it("keeps the port and drops any path of the LiveKit address", () => {
    expect(directive(contentPolicy("ws://localhost:7880/rtc"), "connect-src")).toBe(
      "connect-src 'self' ws://localhost:7880 http://localhost:7880",
    );
  });

  it("falls back to this site only when the address is missing or unusable", () => {
    for (const address of [undefined, "", "not a url", "wss://lk.example; script-src *"]) {
      const policy = contentPolicy(address);
      expect(directive(policy, "connect-src")).toBe("connect-src 'self'");
      expect(policy).not.toContain("*");
    }
  });

  it("allows no inline styles, and eval only in development", () => {
    expect(directive(contentPolicy("wss://lk.example"), "style-src")).toBe("style-src 'self'");
    expect(contentPolicy("wss://lk.example")).not.toContain("'unsafe-eval'");
    expect(contentPolicy("wss://lk.example", true)).toContain("'unsafe-eval'");
  });
});

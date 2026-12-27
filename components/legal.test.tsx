// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";

describe("legal pages", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("PRV-8 the notice says who runs the site, on what grounds, and what rights people have", () => {
    render(<PrivacyPage />);
    for (const part of [
      "run by Cobaltwright, based in the United States",
      "IONOS hosts our mailbox",
      "withdraw your consent",
      "no automated decisions",
      "Our legal grounds",
      "within one month",
      "data protection authority",
      "Global Privacy Control",
      "children under 16",
      "Last updated:",
    ]) {
      expect(text()).toContain(part);
    }
  });

  it("PRV-11 the terms say what is not allowed, how to report it and that legal rights stay", () => {
    render(<TermsPage />);
    for (const part of [
      "run by Cobaltwright, based in the United States",
      "there is nothing to pay",
      "stays yours",
      "MIT License",
      "for example when Natuvella or the law changes",
      "cannot reach emergency services",
      "tell you what we decided and why",
      "mandatory laws of the country or state where you live",
    ]) {
      expect(text()).toContain(part);
    }
  });

  it("shows the contact address of the deployment when one is set", () => {
    vi.stubEnv("PRIVACY_CONTACT", "hello@example.test");
    render(<TermsPage />);
    expect(screen.getAllByRole("link", { name: "hello@example.test" })[0]).toHaveAttribute("href", "mailto:hello@example.test");
  });
});

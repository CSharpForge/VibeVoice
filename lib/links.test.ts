import { describe, expect, it } from "vitest";

import { splitLinks } from "./links";

const links = (text: string) =>
  splitLinks(text).flatMap((part) => (part.href ? [part.href] : []));

describe("splitLinks", () => {
  it("leaves text without addresses alone", () => {
    expect(splitLinks("hello <b>there</b>")).toEqual([{ text: "hello <b>there</b>" }]);
  });

  it("finds addresses and keeps the text around them", () => {
    expect(splitLinks("see https://a.example/x?y=1#z and http://b.example!")).toEqual([
      { text: "see " },
      { text: "https://a.example/x?y=1#z", href: "https://a.example/x?y=1#z" },
      { text: " and " },
      { text: "http://b.example", href: "http://b.example" },
      { text: "!" },
    ]);
  });

  it("leaves a sentence's punctuation and brackets out, but keeps the address's own", () => {
    expect(links("(https://a.example/page).")).toEqual(["https://a.example/page"]);
    expect(links("https://a.example/Tea_(drink)")).toEqual(["https://a.example/Tea_(drink)"]);
  });

  it("only links http and https", () => {
    expect(links("javascript:alert(1) data:text/html,x file:///etc ftp://a.example")).toEqual([]);
    expect(links("https://")).toEqual([]);
  });

  it("does not link addresses that pretend to be another site", () => {
    expect(links("https://bank.example@evil.example/")).toEqual([]);
    expect(links("https://a.example/\u202egpj.exe")).toEqual(["https://a.example/"]);
  });

  it("never loses text", () => {
    for (const text of ["https://a.example.", "x https://u@b.example y", "https://a.example https://b.example"]) {
      expect(splitLinks(text).map((part) => part.text).join("")).toBe(text);
    }
  });
});

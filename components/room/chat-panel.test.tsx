// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { type ChatMessage, ChatPanel } from "./chat-panel";

const message = (id: number, mine = false): ChatMessage => ({
  id: String(id),
  sender: "Ada",
  text: `message ${id}`,
  mine,
});

function panel(messages: ChatMessage[], selected = true) {
  return (
    <ChatPanel disabled={false} messages={messages} onSend={vi.fn()} selected={selected} />
  );
}

// jsdom has no layout: 100 px of list for 1000 px of messages.
function layOut(visible = true) {
  const list = screen.getByRole("log");
  Object.defineProperty(list, "scrollHeight", { configurable: true, value: 1000 });
  Object.defineProperty(list, "clientHeight", {
    configurable: true,
    value: visible ? 100 : 0,
  });
  return list;
}

describe("chat panel", () => {
  it("follows new messages", () => {
    const { rerender } = render(panel([message(1)]));
    const list = layOut();
    rerender(panel([message(1), message(2)]));
    expect(list.scrollTop).toBe(1000);
  });

  it("stays put while someone reads older messages, and offers the way back", async () => {
    const { rerender } = render(panel([message(1)]));
    const list = layOut();
    list.scrollTop = 200;
    fireEvent.scroll(list);
    expect(screen.queryByRole("button", { name: /new messages/i })).toBeNull();

    rerender(panel([message(1), message(2)]));
    expect(list.scrollTop).toBe(200);
    await userEvent.click(screen.getByRole("button", { name: /new messages/i }));
    expect(list.scrollTop).toBe(1000);
    fireEvent.scroll(list);
    expect(screen.queryByRole("button", { name: /new messages/i })).toBeNull();
  });

  it("goes to the end for our own message", () => {
    const { rerender } = render(panel([message(1)]));
    const list = layOut();
    list.scrollTop = 200;
    fireEvent.scroll(list);
    rerender(panel([message(1), message(2, true)]));
    expect(list.scrollTop).toBe(1000);
  });

  it("goes to the newest message when a narrow screen switches to the chat", () => {
    const { rerender } = render(panel([message(1)], false));
    const list = layOut(false);
    list.scrollTop = 0;
    fireEvent.scroll(list);
    rerender(panel([message(1)], true));
    expect(list.scrollTop).toBe(1000);
  });

  it("links addresses safely and leaves markup as text", () => {
    render(panel([{ ...message(1), text: "<b>x</b> https://a.example/y." }]));
    const link = screen.getByRole("link", { name: "https://a.example/y" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(screen.getByRole("log")).toHaveTextContent("<b>x</b> https://a.example/y.");
  });
});

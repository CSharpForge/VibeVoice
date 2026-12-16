import { describe, expect, it } from "vitest";

import {
  appendChatMessage,
  decodeChatMessage,
  encodeChatMessage,
  MAX_CHAT_LENGTH,
  MAX_CHAT_MESSAGES,
} from "./chat";

describe("appendChatMessage", () => {
  it("adds the message at the end", () => {
    expect(appendChatMessage([1, 2], 3)).toEqual([1, 2, 3]);
  });

  it("drops the oldest messages past the cap", () => {
    expect(appendChatMessage([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
  });

  it("never keeps more than the default cap", () => {
    let history: number[] = [];
    for (let i = 0; i < MAX_CHAT_MESSAGES + 50; i += 1) {
      history = appendChatMessage(history, i);
    }
    expect(history).toHaveLength(MAX_CHAT_MESSAGES);
    expect(history[0]).toBe(50);
    expect(history.at(-1)).toBe(MAX_CHAT_MESSAGES + 49);
  });
});

describe("chat packets", () => {
  it("round-trips text, trimmed", () => {
    expect(decodeChatMessage(encodeChatMessage("  héllo 👋 "))).toBe("héllo 👋");
  });

  it("ignores empty and over-long messages", () => {
    expect(decodeChatMessage(encodeChatMessage("   "))).toBeNull();
    expect(decodeChatMessage(encodeChatMessage("x".repeat(MAX_CHAT_LENGTH)))).toHaveLength(
      MAX_CHAT_LENGTH,
    );
    expect(decodeChatMessage(encodeChatMessage("x".repeat(MAX_CHAT_LENGTH + 1)))).toBeNull();
  });
});

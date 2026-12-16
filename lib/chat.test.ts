import { describe, expect, it } from "vitest";

import {
  appendChatMessage,
  createChatRateLimiter,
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

describe("createChatRateLimiter", () => {
  it("allows a burst, then one message per refill interval", () => {
    const limiter = createChatRateLimiter(3, 1000);
    expect([0, 1, 2, 3].map(() => limiter.allow("a", 0))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(limiter.allow("a", 500)).toBe(false);
    expect(limiter.allow("a", 1000)).toBe(true);
    expect(limiter.allow("a", 1000)).toBe(false);
  });

  it("limits each sender separately", () => {
    const limiter = createChatRateLimiter(1, 1000);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("a", 0)).toBe(false);
    expect(limiter.allow("b", 0)).toBe(true);
  });

  it("never stores more than a full burst after a long pause", () => {
    const limiter = createChatRateLimiter(2, 1000);
    limiter.allow("a", 0);
    expect([1, 2, 3].map(() => limiter.allow("a", 60_000))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("forgets everyone on reset", () => {
    const limiter = createChatRateLimiter(1, 1000);
    limiter.allow("a", 0);
    limiter.reset();
    expect(limiter.allow("a", 0)).toBe(true);
  });
});

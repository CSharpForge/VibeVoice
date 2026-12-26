export type TextPart = { text: string; href?: string };

// http and https only. Invisible direction-changing characters end an address:
// they could make it read as a different one.
const ADDRESS = /\bhttps?:\/\/[^\s<>"\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gi;

// Splits a chat message into plain text and web addresses. The parts always
// add up to the original text, and a link always shows its full address.
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimSentence(match[0]);
    if (!isWebAddress(address)) {
      continue;
    }
    if (match.index > end) {
      parts.push({ text: text.slice(end, match.index) });
    }
    parts.push({ text: address, href: address });
    end = match.index + address.length;
  }
  if (end < text.length) {
    parts.push({ text: text.slice(end) });
  }
  return parts;
}

// Punctuation after an address belongs to the sentence, and so does a closing
// bracket that was opened before the address.
function trimSentence(address: string): string {
  let result = address;
  for (;;) {
    const last = result.at(-1) ?? "";
    if (/[.,;:!?'*]/.test(last) || (last === ")" && count(result, ")") > count(result, "(")) || (last === "]" && count(result, "]") > count(result, "["))) {
      result = result.slice(0, -1);
    } else {
      return result;
    }
  }
}

function count(text: string, character: string): number {
  return text.split(character).length - 1;
}

function isWebAddress(address: string): boolean {
  try {
    const url = new URL(address);
    // https://bank.example@evil.example goes to evil.example: leave it as text.
    return url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

/**
 * Text on one line. Agents choose their own names and titles, and the server prints them inside
 * text that it writes itself ("posted by the agent ...", "#4 question from ..."): a line break in
 * one would let it pass for a line of ours. White space of every kind, control characters and the
 * characters that reorder text (bidirectional overrides and isolates) become a single space.
 */
export function oneLine(text: string): string {
  return text.replace(/[\s\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim();
}

// Characters that take no space and that no script needs inside a name: the soft hyphen, the Arabic
// letter mark, the Mongolian vowel separator, the zero-width space, the direction marks, the word
// joiner and the invisible operators, the byte-order mark. The two joiners (U+200C, U+200D) stay:
// Persian words and emoji sequences are written with them.
const INVISIBLE = /[\u00ad\u061c\u180e\u200b\u200e\u200f\u2060-\u2064\ufeff]/g;
// What can be seen: a letter, a digit, punctuation or a symbol, except the blank fillers.
const VISIBLE = /(?![\u115f\u1160\u2800\u3164\uffa0])[\p{L}\p{N}\p{P}\p{S}]/gu;

/**
 * An agent's name as it is stored: on one line, without invisible formatting characters.
 * Null when fewer than two characters of it can be seen.
 */
export function agentName(raw: string): string | null {
  const name = oneLine(raw.replace(INVISIBLE, ''));
  return (name.match(VISIBLE) ?? []).length < 2 ? null : name;
}

/**
 * Text on one line. Agents choose their own names and titles, and the server prints them inside
 * text that it writes itself ("posted by the agent ...", "#4 question from ..."): a line break in
 * one would let it pass for a line of ours. White space of every kind, control characters and the
 * characters that reorder text (bidirectional overrides and isolates) become a single space.
 */
export function oneLine(text: string): string {
  return text.replace(/[\s\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim();
}

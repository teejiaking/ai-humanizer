/** Text utilities shared by the browser UI and the server. */

const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’.\-][\p{L}\p{M}\p{N}]+)*/gu;

/** Counts words. Chinese and Japanese characters count as one word each, since those scripts don't use spaces. */
export function countWords(text: string): number {
  if (!text) return 0;
  const cjk = text.match(CJK_CHAR)?.length ?? 0;
  const rest = cjk > 0 ? text.replace(CJK_CHAR, " ") : text;
  return cjk + (rest.match(WORD)?.length ?? 0);
}

export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * Abbreviations that are usually followed by a capitalized word or a number,
 * so a period after them does not end the sentence.
 */
const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "mx", "dr", "prof", "sr", "jr", "st", "mt", "rev", "gen", "col", "lt",
  "sgt", "capt", "gov", "sen", "rep", "hon", "pres", "vs", "fig", "figs", "no", "nos", "vol",
  "p", "pp", "ch", "sec", "eq", "approx", "ca", "cf", "e.g", "i.e", "jan", "feb", "mar", "apr",
  "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
]);

function endsWithAbbreviation(textBeforeDot: string): boolean {
  const token = textBeforeDot.match(/(?:^|[\s(\["'“‘])([\p{L}.]+)$/u)?.[1];
  if (!token) return false;
  if (ABBREVIATIONS.has(token.toLowerCase())) return true;
  // Initials such as "J." in "J. K. Rowling".
  if (/^\p{Lu}$/u.test(token)) return true;
  // Dotted abbreviations such as "U.S" or "Ph.D".
  return /^(?:\p{L}{1,2}\.)+\p{L}{1,2}$/u.test(token);
}

const SENTENCE_END = /([.!?…]+)(["'”’)\]]*)(\s+)/g;

/**
 * Splits a single line or paragraph into sentences. Whitespace inside the
 * result is collapsed to single spaces.
 */
export function splitSentences(block: string): string[] {
  const text = block.replace(/\s+/g, " ").trim();
  if (!text) return [];

  const sentences: string[] = [];
  let start = 0;
  SENTENCE_END.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SENTENCE_END.exec(text)) !== null) {
    const [, punctuation, closers, spaces] = match;
    const end = match.index + punctuation.length + closers.length;
    const nextStart = end + spaces.length;
    const nextChar = text.charAt(nextStart);

    if (punctuation === "." && endsWithAbbreviation(text.slice(start, match.index))) continue;
    // A lowercase continuation ("e.g. the", "Why?" she asked) is not a new sentence.
    if (/\p{Ll}/u.test(nextChar)) continue;

    sentences.push(text.slice(start, end));
    start = nextStart;
  }
  if (start < text.length) sentences.push(text.slice(start));
  return sentences.map((sentence) => sentence.trim()).filter(Boolean);
}

/** Markdown headings and short label-like lines without end punctuation. */
export function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^#{1,6}\s/.test(trimmed)) return true;
  return countWords(trimmed) <= 8 && !/[.!?…:;,"”')\]]$/.test(trimmed);
}

/** Leading indentation plus a list, quote, or heading marker, kept verbatim when rewriting a line. */
export function splitLinePrefix(line: string): { prefix: string; body: string } {
  const prefix = line.match(/^\s*(?:[-*+•]\s+|\d{1,3}[.)]\s+|#{1,6}\s+|>\s*)?/)?.[0] ?? "";
  return { prefix, body: line.slice(prefix.length) };
}

/** All sentences in a text, skipping headings. Lines are treated as hard boundaries. */
export function sentencesOf(text: string): string[] {
  const sentences: string[] = [];
  for (const line of normalizeNewlines(text).split("\n")) {
    if (!line.trim() || isHeadingLine(line)) continue;
    sentences.push(...splitSentences(splitLinePrefix(line).body));
  }
  return sentences;
}

const ENGLISH_FUNCTION_WORDS = new Set([
  "the", "and", "of", "to", "a", "in", "is", "that", "it", "for", "on", "with", "as", "are",
  "this", "be", "was", "by", "or", "an", "at", "from", "not", "but", "have", "has", "can",
  "you", "we", "they", "their", "its", "will", "more", "which", "these", "our", "your",
  "about", "than", "also", "into", "how", "what", "when", "there", "been", "were", "would",
  "should", "could", "do", "does", "such", "may", "many", "most", "other", "some", "all", "i",
  "he", "she", "his", "her", "them", "if", "so", "just", "like", "one", "out", "up",
]);

/** Rough check based on how often common English function words appear. */
export function isLikelyEnglish(text: string): boolean {
  const total = countWords(text);
  if (total < 8) return true;
  const latinWords = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let hits = 0;
  for (const word of latinWords) {
    if (ENGLISH_FUNCTION_WORDS.has(word)) hits += 1;
  }
  return hits / total >= 0.12;
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

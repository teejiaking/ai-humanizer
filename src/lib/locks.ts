import { MAX_KEYWORD_LENGTH, MAX_KEYWORDS } from "./options";
import { escapeRegExp } from "./text";

/**
 * "Lock Keywords" and "Lock Citations": strings that must survive the rewrite
 * exactly as written.
 */

export interface LockedItem {
  value: string;
  /** Keywords match regardless of case; citations must match exactly. */
  kind: "keyword" | "citation";
}

const MAX_CITATIONS = 200;

const CITATION_PATTERNS: readonly RegExp[] = [
  // Narrative author-date citations: Smith (2020), Smith and Lee (2019, p. 4), Smith et al. (2021a)
  /\b\p{Lu}[\p{L}'’-]+(?:\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+)?(?:\s+et al\.)?\s+\((?:1[5-9]\d{2}|20\d{2})[a-z]?(?:,\s*(?:pp?\.\s*)?\d+(?:[-–]\d+)?)?\)/gu,
  // Parenthetical citations containing a year: (Smith, 2020), (WHO, 2021; Lee & Park, 2019, p. 12)
  /\([^()\n]{0,150}?\b(?:1[5-9]\d{2}|20\d{2})[a-z]?\b[^()\n]{0,80}\)/gu,
  // Numeric reference markers: [1], [2, 3], [4–6]
  /\[\d{1,4}(?:\s*[-–,]\s*\d{1,4})*\]/gu,
  // URLs
  /\bhttps?:\/\/[^\s<>"'()[\]]+[^\s<>"'()[\].,;:!?]/gu,
  // DOIs
  /\b(?:doi:\s*)?10\.\d{4,9}\/[^\s<>"']+[^\s<>"'.,;:!?)]/giu,
  // Direct quotations of roughly three words or more
  /“[^“”\n]{12,400}”|"[^"\n]{12,400}"/gu,
];

/** Finds citations, references, URLs, and direct quotes, in order of appearance. */
export function detectCitations(text: string): string[] {
  const spans: { start: number; end: number }[] = [];
  for (const pattern of CITATION_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const value = match[0];
      // Parenthetical matches must name an author or organization, not just "(in 2020)".
      if (value.startsWith("(") && !/\p{Lu}/u.test(value)) continue;
      spans.push({ start: match.index, end: match.index + value.length });
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);

  const kept: { start: number; end: number }[] = [];
  for (const span of spans) {
    const last = kept.at(-1);
    if (last && span.start < last.end) continue; // overlaps a longer, earlier match
    kept.push(span);
  }

  const seen = new Set<string>();
  const citations: string[] = [];
  for (const span of kept) {
    const value = text.slice(span.start, span.end);
    if (seen.has(value)) continue;
    seen.add(value);
    citations.push(value);
    if (citations.length >= MAX_CITATIONS) break;
  }
  return citations;
}

/** Trims, de-duplicates (case-insensitively), and caps user keywords. */
export function normalizeKeywords(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const value = item.replace(/\s+/g, " ").trim().slice(0, MAX_KEYWORD_LENGTH);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length >= MAX_KEYWORDS) break;
  }
  return result;
}

function keywordPattern(keyword: string, flags: string): RegExp {
  // Letter/number boundaries so "AI" doesn't match inside "said".
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(keyword)}(?![\\p{L}\\p{N}])`, flags);
}

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, " ");
}

export function containsLocked(text: string, item: LockedItem): boolean {
  const haystack = collapseSpaces(text);
  const needle = collapseSpaces(item.value);
  if (item.kind === "citation") return haystack.includes(needle);
  return keywordPattern(needle, "iu").test(haystack);
}

/** Items that appear in `source` but are missing from `output`. */
export function findMissing(items: readonly LockedItem[], source: string, output: string): LockedItem[] {
  return items.filter((item) => containsLocked(source, item) && !containsLocked(output, item));
}

/** Builds the locked-item list for a request. Keywords not present in the text are dropped. */
export function lockedItemsFor(text: string, keywords: readonly string[], lockCitations: boolean): LockedItem[] {
  const items: LockedItem[] = [];
  for (const value of normalizeKeywords(keywords)) {
    const item: LockedItem = { value, kind: "keyword" };
    if (containsLocked(text, item)) items.push(item);
  }
  if (lockCitations) {
    for (const value of detectCitations(text)) items.push({ value, kind: "citation" });
  }
  return items;
}

const PLACEHOLDER_OPEN = "\uE000";
const PLACEHOLDER_CLOSE = "\uE001";
const PLACEHOLDER_BASE = 0xe100;
const PLACEHOLDER = /\uE000([\uE100-\uF8FF])\uE001/gu;

/**
 * Replaces locked strings with private-use placeholders so rule-based edits
 * can't touch them. `restore` puts the original text back.
 */
export function maskLocked(text: string, items: readonly LockedItem[]): { masked: string; restore: (value: string) => string } {
  const originals: string[] = [];
  const identity = { masked: text, restore: (value: string) => value };
  if (items.length === 0 || text.includes(PLACEHOLDER_OPEN) || text.includes(PLACEHOLDER_CLOSE)) return identity;

  let masked = text;
  const ordered = [...items].sort((a, b) => b.value.length - a.value.length);
  for (const item of ordered) {
    const pattern =
      item.kind === "citation" ? new RegExp(escapeRegExp(item.value), "gu") : keywordPattern(item.value, "giu");
    masked = masked.replace(pattern, (match) => {
      if (originals.length >= 0xf8ff - PLACEHOLDER_BASE) return match;
      originals.push(match);
      return PLACEHOLDER_OPEN + String.fromCharCode(PLACEHOLDER_BASE + originals.length - 1) + PLACEHOLDER_CLOSE;
    });
  }

  return {
    masked,
    restore: (value: string) =>
      value.replace(PLACEHOLDER, (match, code: string) => originals[code.charCodeAt(0) - PLACEHOLDER_BASE] ?? match),
  };
}

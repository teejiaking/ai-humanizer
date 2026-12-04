import { countWords, splitSentences } from "../text";

/**
 * Splits long text into chunks at paragraph (or, if needed, sentence)
 * boundaries so each model call stays short and chunks can run in parallel.
 */

export interface Chunk {
  text: string;
  /** Whitespace that separated this chunk from the previous one in the original. */
  separator: string;
}

interface Unit {
  text: string;
  separator: string;
  words: number;
}

/** Inputs up to this size go to the model in a single call. */
export const SINGLE_CHUNK_WORDS = 700;
const TARGET_CHUNK_WORDS = 500;

/** Groups consecutive pieces of one paragraph into units of at most `maxWords`. */
function groupPieces(pieces: readonly string[], joiner: string, firstSeparator: string, maxWords: number): Unit[] {
  const units: Unit[] = [];
  let current: string[] = [];
  let currentWords = 0;
  const flush = () => {
    if (current.length === 0) return;
    units.push({ text: current.join(joiner), separator: units.length === 0 ? firstSeparator : joiner, words: currentWords });
    current = [];
    currentWords = 0;
  };
  for (const piece of pieces) {
    const words = countWords(piece);
    if (current.length > 0 && currentWords + words > maxWords) flush();
    current.push(piece);
    currentWords += words;
  }
  flush();
  return units;
}

function toUnits(text: string, maxWords: number): Unit[] {
  const units: Unit[] = [];
  // Odd indexes hold the blank-line separators.
  const parts = text.split(/(\n[ \t]*\n\s*)/);
  for (let index = 0; index < parts.length; index += 2) {
    const paragraph = parts[index];
    const separator = index === 0 ? "" : parts[index - 1];
    if (!paragraph.trim()) continue;

    const words = countWords(paragraph);
    if (words <= maxWords) {
      units.push({ text: paragraph, separator, words });
    } else if (paragraph.includes("\n")) {
      // A long list or line-broken block: split between lines.
      units.push(...groupPieces(paragraph.split("\n"), "\n", separator, maxWords));
    } else {
      // A single very long paragraph: split between sentences.
      units.push(...groupPieces(splitSentences(paragraph), " ", separator, maxWords));
    }
  }
  return units;
}

export function chunkText(text: string): Chunk[] {
  const total = countWords(text);
  if (total <= SINGLE_CHUNK_WORDS) return [{ text, separator: "" }];

  const count = Math.ceil(total / TARGET_CHUNK_WORDS);
  const target = total / count;
  const units = toUnits(text, Math.ceil(target * 1.3));

  const chunks: Chunk[] = [];
  let current: Unit[] = [];
  let currentWords = 0;
  const flush = () => {
    if (current.length === 0) return;
    chunks.push({
      separator: current[0].separator,
      text: current.map((unit, index) => (index === 0 ? unit.text : unit.separator + unit.text)).join(""),
    });
    current = [];
    currentWords = 0;
  };

  for (const unit of units) {
    if (current.length > 0 && currentWords + unit.words > target * 1.15 && currentWords >= target * 0.5) flush();
    current.push(unit);
    currentWords += unit.words;
  }
  flush();
  return chunks;
}

export function joinChunks(chunks: readonly Chunk[], outputs: readonly string[]): string {
  return outputs.map((output, index) => (index === 0 ? output : chunks[index].separator + output)).join("");
}

/** Runs `task` over `items` with at most `limit` in flight, preserving order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    // Stop starting new work once any task has failed.
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await task(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  });
  await Promise.all(workers);
  return results;
}

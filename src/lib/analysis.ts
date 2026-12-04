import {
  AI_MARKERS,
  CONTRACTION,
  EM_DASH,
  FORMULAIC_PATTERNS,
  SOFT_TRANSITION_OPENER,
  TRANSITION_OPENER,
} from "./ai-patterns";
import { clamp01, countWords, isLikelyEnglish, sentencesOf } from "./text";

/**
 * Heuristic "AI-pattern" analysis. It measures habits that are common in
 * machine-written English (stock vocabulary, uniform sentence rhythm, stock
 * transitions, formulaic constructions). It is an explainable estimate, not a
 * replica of any third-party AI detector.
 */

export type SignalId =
  | "vocabulary"
  | "rhythm"
  | "transitions"
  | "structures"
  | "dashes"
  | "contractions"
  | "wordLength";

export interface Signal {
  id: SignalId;
  label: string;
  /** 0 (human-like) to 1 (AI-like). */
  score: number;
  detail: string;
}

export type Verdict = "human" | "mixed" | "ai";

export interface TextAnalysis {
  /** 0 to 100. Higher means more AI-like patterns. */
  score: number;
  verdict: Verdict;
  /** False for very short or non-English text. */
  reliable: boolean;
  english: boolean;
  words: number;
  sentences: number;
  signals: Signal[];
  flagged: { phrase: string; count: number }[];
}

const WEIGHTS: Record<SignalId, number> = {
  vocabulary: 0.36,
  rhythm: 0.2,
  transitions: 0.14,
  structures: 0.12,
  dashes: 0.05,
  contractions: 0.07,
  wordLength: 0.06,
};

export const MIN_RELIABLE_WORDS = 50;

export function verdictFor(score: number): Verdict {
  if (score >= 60) return "ai";
  if (score >= 30) return "mixed";
  return "human";
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  ai: "Likely AI",
  mixed: "Mixed",
  human: "Likely human",
};

function countMatches(re: RegExp, text: string): number {
  re.lastIndex = 0;
  return text.match(re)?.length ?? 0;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function analyzeText(text: string): TextAnalysis {
  const words = countWords(text);
  const sentences = sentencesOf(text);
  const english = isLikelyEnglish(text);
  const signals: Signal[] = [];
  const flagged: { phrase: string; count: number }[] = [];

  if (words === 0) {
    return {
      score: 0,
      verdict: "human",
      reliable: false,
      english,
      words,
      sentences: 0,
      signals,
      flagged,
    };
  }

  const per100 = (count: number) => (count / words) * 100;
  const weights: Partial<Record<SignalId, number>> = {};

  // Sentence rhythm: AI text tends to keep sentences at a similar length.
  const lengths = sentences.map(countWords).filter((length) => length > 0);
  if (lengths.length >= 4) {
    const mean = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    const variance = lengths.reduce((sum, length) => sum + (length - mean) ** 2, 0) / lengths.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    const variety = cv < 0.35 ? "very little" : cv < 0.5 ? "somewhat" : "a lot";
    signals.push({
      id: "rhythm",
      label: "Sentence rhythm",
      score: clamp01((0.62 - cv) / 0.37),
      detail: `Sentence length varies ${variety} (average ${Math.round(mean)} words).`,
    });
    weights.rhythm = WEIGHTS.rhythm;
  } else {
    signals.push({
      id: "rhythm",
      label: "Sentence rhythm",
      score: 0.5,
      detail: "Too few sentences to judge rhythm.",
    });
    weights.rhythm = WEIGHTS.rhythm * 0.5;
  }

  const dashes = countMatches(EM_DASH, text);
  signals.push({
    id: "dashes",
    label: "Em dashes",
    score: clamp01(per100(dashes) / 0.8),
    detail: dashes === 0 ? "No em dashes." : `${plural(dashes, "em dash", "em dashes")}.`,
  });
  weights.dashes = WEIGHTS.dashes;

  if (english) {
    let markerWeight = 0;
    let markerCount = 0;
    for (const marker of AI_MARKERS) {
      const count = countMatches(marker.re, text);
      if (count > 0) {
        markerWeight += count * marker.weight;
        markerCount += count;
        flagged.push({ phrase: marker.label, count });
      }
    }
    flagged.sort((a, b) => b.count - a.count);
    signals.push({
      id: "vocabulary",
      label: "AI-typical wording",
      score: clamp01((per100(markerWeight) - 0.6) / 3.4),
      detail:
        markerCount === 0
          ? "No common AI words or phrases found."
          : `${plural(markerCount, "word or phrase", "words or phrases")} that AI models overuse.`,
    });
    weights.vocabulary = WEIGHTS.vocabulary;

    let transitionCount = 0;
    let transitionWeight = 0;
    for (const sentence of sentences) {
      const start = sentence.replace(/^["'“‘(\[]+/, "");
      if (TRANSITION_OPENER.test(start)) {
        transitionCount += 1;
        transitionWeight += 1;
      } else if (SOFT_TRANSITION_OPENER.test(start)) {
        transitionCount += 1;
        transitionWeight += 0.4;
      }
    }
    const sentenceCount = Math.max(1, sentences.length);
    signals.push({
      id: "transitions",
      label: "Stock transitions",
      score: clamp01(transitionWeight / sentenceCount / 0.3),
      detail: `${transitionCount} of ${plural(sentenceCount, "sentence")} open with a stock transition.`,
    });
    weights.transitions = WEIGHTS.transitions;

    let structureWeight = 0;
    let structureCount = 0;
    for (const pattern of FORMULAIC_PATTERNS) {
      const count = countMatches(pattern.re, text);
      structureWeight += count * pattern.weight;
      structureCount += count;
    }
    signals.push({
      id: "structures",
      label: "Formulaic structures",
      score: clamp01(per100(structureWeight) / 1.2),
      detail:
        structureCount === 0
          ? "No templated constructions found."
          : `${plural(structureCount, "templated construction")} such as "not only … but also" or lists of three.`,
    });
    weights.structures = WEIGHTS.structures;

    const contractions = countMatches(CONTRACTION, text);
    signals.push({
      id: "contractions",
      label: "Contractions",
      score: clamp01(1 - per100(contractions) / 1.5),
      detail: contractions === 0 ? "No contractions (it's, don't)." : `${plural(contractions, "contraction")}.`,
    });
    weights.contractions = WEIGHTS.contractions;

    const latinWords = text.match(/[A-Za-z]+/g) ?? [];
    if (latinWords.length > 0) {
      const letters = latinWords.reduce((sum, item) => sum + item.length, 0);
      const average = letters / latinWords.length;
      signals.push({
        id: "wordLength",
        label: "Word length",
        score: clamp01((average - 4.55) / 0.85),
        detail: `Average word is ${average.toFixed(1)} letters long.`,
      });
      weights.wordLength = WEIGHTS.wordLength;
    }
  }

  let weighted = 0;
  let totalWeight = 0;
  for (const signal of signals) {
    const weight = weights[signal.id] ?? 0;
    weighted += signal.score * weight;
    totalWeight += weight;
  }
  const score = totalWeight > 0 ? Math.round((weighted / totalWeight) * 100) : 0;
  // Show the strongest kinds of evidence first.
  signals.sort((a, b) => WEIGHTS[b.id] - WEIGHTS[a.id]);

  return {
    score,
    verdict: verdictFor(score),
    reliable: english && words >= MIN_RELIABLE_WORDS && sentences.length >= 3,
    english,
    words,
    sentences: sentences.length,
    signals,
    flagged: flagged.slice(0, 15),
  };
}

/**
 * Turns the weakest signals into concrete editing instructions. Autopilot
 * passes these to the model when it refines a draft.
 */
export function describeIssues(analysis: TextAnalysis, options: { conversational: boolean }): string[] {
  const issues: string[] = [];
  const byId = new Map(analysis.signals.map((signal) => [signal.id, signal]));
  const score = (id: SignalId) => byId.get(id)?.score ?? 0;

  if (analysis.flagged.length > 0 && score("vocabulary") >= 0.2) {
    const phrases = analysis.flagged
      .slice(0, 10)
      .map((item) => `"${item.phrase}"`)
      .join(", ");
    issues.push(`Replace these overused AI-sounding words and phrases with plain, specific wording: ${phrases}.`);
  }
  if (score("rhythm") >= 0.35 && analysis.sentences >= 4) {
    issues.push(
      "Sentence lengths are too uniform. Mix short sentences (under 8 words) with longer ones, and vary how sentences begin.",
    );
  }
  if (score("transitions") >= 0.35) {
    issues.push(
      'Too many sentences open with stock transitions such as "Additionally", "Moreover", or "Overall". Remove most of them and let ideas connect naturally.',
    );
  }
  if (score("structures") >= 0.35) {
    issues.push(
      'Remove formulaic constructions such as "not only … but also", "it\'s not X, it\'s Y", "whether you\'re X or Y", and lists of three used for rhythm.',
    );
  }
  if (score("dashes") >= 0.35) {
    issues.push("Replace em dashes with commas, colons, parentheses, or separate sentences.");
  }
  if (options.conversational && score("contractions") >= 0.6) {
    issues.push("Use contractions where they sound natural (it's, don't, you're).");
  }
  if (score("wordLength") >= 0.5) {
    issues.push("Prefer short, everyday words over long formal ones where the meaning stays the same.");
  }
  return issues;
}

/**
 * Options and limits shared by the browser UI and the API route.
 * Keep this file free of server-only or browser-only code.
 */

export const STYLE_IDS = [
  "general",
  "academic",
  "blog",
  "formal",
  "informal",
  "expand",
  "simplify",
] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const STRENGTH_IDS = ["quality", "balance", "enhanced"] as const;
export type StrengthId = (typeof STRENGTH_IDS)[number];

export const MODE_IDS = ["basic", "autopilot"] as const;
export type ModeId = (typeof MODE_IDS)[number];

export interface OptionInfo<T extends string> {
  id: T;
  label: string;
  hint: string;
}

export const STYLE_OPTIONS: readonly OptionInfo<StyleId>[] = [
  { id: "general", label: "General", hint: "Natural, everyday writing" },
  { id: "academic", label: "Academic", hint: "Formal and precise, for essays and papers" },
  { id: "blog", label: "Blog", hint: "Friendly and easy to skim" },
  { id: "formal", label: "Formal", hint: "Professional, for business writing" },
  { id: "informal", label: "Informal", hint: "Casual and conversational" },
  { id: "expand", label: "Expand", hint: "Adds explanation and detail" },
  { id: "simplify", label: "Simplify", hint: "Short sentences and plain words" },
];

export const STRENGTH_OPTIONS: readonly OptionInfo<StrengthId>[] = [
  { id: "quality", label: "Quality", hint: "Light edits, closest to your wording" },
  { id: "balance", label: "Balance", hint: "Rephrases sentences, keeps your structure" },
  { id: "enhanced", label: "Enhanced", hint: "Deep rewrite for the most natural result" },
];

export const MODE_OPTIONS: readonly OptionInfo<ModeId>[] = [
  { id: "basic", label: "Basic", hint: "One rewrite pass" },
  {
    id: "autopilot",
    label: "Autopilot",
    hint: "Rewrites up to 3 times and keeps the most natural version",
  },
];

/** Styles where contractions and a conversational register are appropriate. */
export const CONVERSATIONAL_STYLES: ReadonlySet<StyleId> = new Set<StyleId>([
  "general",
  "blog",
  "informal",
  "expand",
  "simplify",
]);

export const MAX_INPUT_WORDS = 3000;
/** Autopilot refines its own drafts, which can be longer than the input (for example with "Expand"). */
export const MAX_DRAFT_WORDS = MAX_INPUT_WORDS * 2;
export const MAX_TEXT_CHARS = 60_000;
export const MIN_INPUT_WORDS = 5;
export const MAX_KEYWORDS = 25;
export const MAX_KEYWORD_LENGTH = 80;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const AUTOPILOT_MAX_PASSES = 3;
/** Autopilot stops early once the AI-pattern score is at or below this value. */
export const AUTOPILOT_TARGET_SCORE = 20;

export function isStyleId(value: unknown): value is StyleId {
  return typeof value === "string" && (STYLE_IDS as readonly string[]).includes(value);
}

export function isStrengthId(value: unknown): value is StrengthId {
  return typeof value === "string" && (STRENGTH_IDS as readonly string[]).includes(value);
}

export function isModeId(value: unknown): value is ModeId {
  return typeof value === "string" && (MODE_IDS as readonly string[]).includes(value);
}

export function labelFor<T extends string>(options: readonly OptionInfo<T>[], id: T): string {
  return options.find((option) => option.id === id)?.label ?? id;
}

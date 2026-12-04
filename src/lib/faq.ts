import { formatCount } from "./text";
import { MAX_INPUT_WORDS } from "./options";

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "What does an AI humanizer do?",
    answer:
      "It rewrites text so it reads as if a person wrote it. The humanizer changes word choice, sentence rhythm, and structure, and removes the stock phrases language models overuse, while keeping your meaning, facts, and formatting.",
  },
  {
    question: "Will the rewrite change my meaning?",
    answer:
      "It shouldn't. Every style is instructed to keep facts, figures, names, and claims as they are, and your paragraphs stay in the same order. Expand adds explanation but no new facts, and Simplify switches to plainer words. Read the result before you use it, as you would with any edit.",
  },
  {
    question: "Which style and strength should I choose?",
    answer:
      "Start with General and Balance. Use Academic for essays and papers, Formal for business writing, Blog or Informal for a relaxed voice, Expand to add detail, and Simplify for easier reading. Pick Quality to stay close to your wording, or Enhanced for a deeper rewrite.",
  },
  {
    question: "What's the difference between Basic and Autopilot?",
    answer:
      "Basic rewrites your text once. Autopilot rewrites it, checks the AI-pattern score, and runs up to two more targeted passes on whatever still reads as machine-written. It keeps the best draft, so it takes a little longer.",
  },
  {
    question: "Is the AI-pattern score the same as Turnitin or GPTZero?",
    answer:
      "No. It's a transparent estimate based on writing habits: AI-typical vocabulary, uniform sentence length, stock transitions, and formulaic phrasing. Third-party detectors use their own models, change often, and can disagree with each other, so no tool can promise a particular result from them.",
  },
  {
    question: "Can I keep certain words unchanged?",
    answer:
      "Yes. Use Lock keywords for names and terms, and Lock citations to keep references such as (Smith, 2021) or [3], links, DOIs, and direct quotes exactly as written.",
  },
  {
    question: "Is my text stored?",
    answer:
      "This site doesn't save your text on its server. It's sent to the AI model only to produce the rewrite, and the model provider handles it under its own data policy. Your history stays in your browser's local storage, and you can clear it at any time.",
  },
  {
    question: "Which languages are supported?",
    answer:
      "With an AI model connected, you can paste text in any language the model supports and the rewrite comes back in the same language. The AI-pattern score and the built-in fallback engine are tuned for English.",
  },
  {
    question: "How much text can I humanize at once?",
    answer: `Up to ${formatCount(MAX_INPUT_WORDS)} words per request. Uploaded files can be up to 10 MB, and longer documents can be humanized in parts.`,
  },
];

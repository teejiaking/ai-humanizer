/**
 * Writing patterns that show up far more often in AI-generated English text
 * than in human writing. Used by the AI-pattern analyzer and the rewrite prompt.
 */

export interface Marker {
  /** Short label shown to users when the marker is found. */
  label: string;
  re: RegExp;
  /** How strongly the marker suggests machine-written text. */
  weight: number;
}

function word(pattern: string): RegExp {
  return new RegExp(`\\b(?:${pattern})\\b`, "giu");
}

const APOS = "['’]";

const MARKER_SOURCES: ReadonlyArray<readonly [label: string, pattern: string, weight: number]> = [
  ["delve", "delv(?:e|es|ed|ing)", 1.5],
  ["tapestry", "tapestr(?:y|ies)", 1.5],
  ["testament to", "testament to", 1.5],
  [
    "in today's world",
    `in today${APOS}?s (?:(?:fast-paced|digital|modern|ever-changing|rapidly (?:changing|evolving)|interconnected|competitive|dynamic|tech-driven|data-driven) ){0,2}(?:world|age|era|landscape|society|market|environment|economy)`,
    1.5,
  ],
  ["ever-evolving", "ever[- ](?:evolving|changing)", 1.2],
  ["fast-paced", "fast[- ]paced", 0.8],
  ["rapidly evolving", "rapidly (?:evolving|changing)", 0.8],
  ["digital age", "(?:the )?digital age", 0.8],
  [
    "navigate the complexities",
    "navigat(?:e|es|ed|ing) (?:the |these |its |their )?(?:complexities|intricacies|challenges|nuances|landscape|maze|waters)",
    1.5,
  ],
  [
    "it's important to note",
    `(?:it is|it${APOS}s) (?:important|worth|crucial|essential|vital) (?:to note|noting|mentioning|to remember|to understand|to recognize|to consider|to emphasize|to highlight)`,
    1.5,
  ],
  [
    "plays a crucial role",
    "play(?:s|ed|ing)? (?:a|an) (?:crucial|pivotal|vital|key|significant|important|central|critical|essential|instrumental) role",
    1.3,
  ],
  ["myriad", "myriad", 1.3],
  ["plethora", "plethora", 1.3],
  ["realm", "realms?", 1.2],
  ["embark on", "embark(?:s|ed|ing)? (?:on|upon)", 1.3],
  ["unlock the potential", "unlock(?:s|ed|ing)? (?:the |your |its |their |our )?(?:full |true )?potential", 1.3],
  ["harness the power", "(?:harness|unleash)(?:es|ed|ing|s)? the (?:full |true )?power", 1.3],
  ["game-changer", "game[- ]chang(?:er|ers|ing)", 1.2],
  ["seamless", "seamless(?:ly)?", 1.0],
  ["multifaceted", "multi-?faceted", 1.2],
  ["intricate", "intrica(?:te|tely|cies|cy)", 1.0],
  ["holistic", "holistic(?:ally)?", 1.0],
  ["paramount", "paramount", 1.0],
  ["pivotal", "pivotal", 1.0],
  ["meticulous", "meticulous(?:ly)?", 1.0],
  ["commendable", "commendable", 1.0],
  ["bustling", "bustling", 1.0],
  ["vibrant", "vibrant", 0.9],
  ["nestled", "nestled", 1.0],
  ["beacon of", "beacons? of", 1.2],
  ["labyrinth", "labyrinth(?:ine|s)?", 1.0],
  ["kaleidoscope", "kaleidoscop(?:e|es|ic)", 1.2],
  ["treasure trove", "treasure troves?", 1.2],
  ["dive into", "(?:deep[- ]dive|div(?:e|es|ing) (?:deep |deeper )?into)", 1.0],
  ["shed light on", "shed(?:s|ding)? (?:some |new )?light on", 1.0],
  [
    "foster",
    "foster(?:s|ed|ing)?(?! (?:care|parent|parents|child|children|home|homes|family|families|kid|kids|mother|father|dog|dogs|cat|cats))",
    1.0,
  ],
  ["underscore", "underscor(?:e|es|ed|ing)(?= (?:the|how|that|its|their|our|this|these|a|an|why|what)\\b)", 1.0],
  ["showcase", "showcas(?:e|es|ed|ing)", 0.8],
  ["resonate", "resonat(?:e|es|ed|ing)", 0.8],
  ["elevate", "elevat(?:e|es|ing)", 0.8],
  ["empower", "empower(?:s|ed|ing|ment)?", 0.8],
  ["streamline", "streamlin(?:e|es|ed|ing)", 0.8],
  ["leverage", "leverag(?:e|es|ed|ing)", 1.0],
  ["utilize", "utili[sz](?:e|es|ed|ing|ation)", 1.0],
  ["robust", "robust(?:ness)?", 1.0],
  ["crucial", "crucial(?:ly)?", 1.0],
  ["comprehensive", "comprehensive(?:ly)?", 0.6],
  ["transformative", "transformative", 1.0],
  ["revolutionize", "revolutioni[sz](?:e|es|ed|ing)", 1.0],
  ["cutting-edge", "cutting[- ]edge", 1.0],
  ["state-of-the-art", "state[- ]of[- ]the[- ]art", 0.6],
  ["groundbreaking", "groundbreaking", 0.8],
  ["unparalleled", "unparalleled", 0.8],
  ["innovative", "innovative", 0.5],
  ["dynamic", "dynamic", 0.4],
  ["landscape", "landscapes?", 0.6],
  ["journey", "journeys?", 0.5],
  ["invaluable", "invaluable", 0.8],
  ["noteworthy", "noteworthy", 0.8],
  ["insightful", "insightful", 0.6],
  ["profound", "profound(?:ly)?", 0.6],
  ["nuanced", "nuanced", 0.5],
  ["endeavor", "endeavou?rs?", 0.8],
  ["facilitate", "facilitat(?:e|es|ed|ing)", 0.6],
  ["subsequently", "subsequently", 0.6],
  ["thereby", "thereby", 0.7],
  ["furthermore", "furthermore", 1.0],
  ["moreover", "moreover", 1.0],
  ["additionally", "additionally", 0.8],
  ["in conclusion", "in conclusion|in summary|to sum up|to summarize", 1.0],
  ["ultimately", "ultimately", 0.6],
  ["notably", "notably", 0.6],
  ["enhance", "enhanc(?:e|es|ed|ing|ement|ements)", 0.5],
  ["optimize", "optimi[sz](?:e|es|ed|ing)", 0.4],
  ["align with", "align(?:s|ed)? with", 0.5],
  ["valuable insights", "valuable (?:insights|lessons|resources?|tools?)", 0.8],
  ["deeper understanding", "(?:a )?deeper understanding", 0.8],
  ["serves as", "serv(?:e|es|ed|ing) as (?:a|an|the)", 0.6],
  ["stands as", "stand(?:s|ing)? as (?:a|an|the)", 0.8],
  ["catalyst", "catalysts?", 0.7],
  ["paradigm", "paradigms?", 0.7],
  ["synergy", "synerg(?:y|ies|istic)", 0.8],
  ["key takeaway", "key takeaways?", 0.8],
  ["boasts", "boast(?:s|ing)", 0.6],
  ["in essence", "in essence", 0.8],
  ["it's essential to", `(?:it is|it${APOS}s) (?:essential|vital|imperative) (?:to|that)`, 1.0],
  ["a wide range of", "(?:a )?wide (?:range|array|variety|spectrum) of", 0.5],
  ["numerous", "numerous", 0.5],
  ["ensure", "ensur(?:e|es|ed|ing)", 0.4],
  ["commence", "commenc(?:e|es|ed|ing)", 0.6],
  ["aforementioned", "aforementioned", 0.8],
  ["embrace", "embrac(?:e|es|ed|ing)", 0.5],
  ["unwavering", "unwavering", 1.0],
  ["indelible", "indelible", 1.0],
  ["captivating", "captivat(?:e|es|ed|ing)", 0.8],
  ["spearhead", "spearhead(?:s|ed|ing)?", 0.7],
  ["bolster", "bolster(?:s|ed|ing)?", 0.7],
  ["pave the way", "pav(?:e|es|ed|ing) the way", 0.8],
  ["at its core", "at (?:its|their|the) core", 0.8],
  ["when it comes to", "when it comes to", 0.5],
  ["it is clear that", `(?:it is|it${APOS}s) (?:clear|evident|undeniable) that`, 0.8],
  ["let's explore", `let${APOS}s (?:explore|dive|delve|take a closer look|unpack|break (?:it|this) down)`, 1.0],
  ["significantly", "significantly", 0.3],
];

export const AI_MARKERS: readonly Marker[] = MARKER_SOURCES.map(([label, pattern, weight]) => ({
  label,
  re: word(pattern),
  weight,
}));

/** Constructions that read as templated rather than written. */
export const FORMULAIC_PATTERNS: readonly Marker[] = [
  { label: "not only … but also", re: /\bnot only\b[^.!?\n]{1,120}?\bbut(?: also)?\b/giu, weight: 1 },
  {
    label: "it's not X, it's Y",
    re: new RegExp(
      `\\b(?:it|this|that)(?: is|${APOS}s) not (?:just |only |merely |simply |about )?[^.!?\\n]{1,80}?[,;:—–-]\\s*(?:it|this|that)(?: is|${APOS}s)\\b`,
      "giu",
    ),
    weight: 1,
  },
  {
    label: "isn't just X",
    re: new RegExp(`\\b(?:isn${APOS}t|is not|aren${APOS}t|are not) (?:just|merely|simply) (?:about )?`, "giu"),
    weight: 0.7,
  },
  {
    label: "whether you're X or Y",
    re: new RegExp(`\\bwhether (?:you${APOS}re|you are|it${APOS}s|it is)\\b[^.!?\\n]{1,100}?\\bor\\b`, "giu"),
    weight: 1,
  },
  {
    label: "list of three",
    re: /\b[\p{L}'’-]+(?: [\p{L}'’-]+){0,2}, [\p{L}'’-]+(?: [\p{L}'’-]+){0,2},? and [\p{L}'’-]+/giu,
    weight: 0.3,
  },
];

/** Stock openers. "However" and "Finally" are common in human writing too, so they count half. */
export const TRANSITION_OPENER =
  /^(?:additionally|furthermore|moreover|in addition|overall|ultimately|in conclusion|in summary|to summarize|to sum up|consequently|therefore|thus|hence|notably|importantly|indeed|nevertheless|nonetheless|similarly|likewise|conversely|subsequently|accordingly|as a result|in essence|firstly|secondly|thirdly|lastly|in today['’]s|by (?:doing so|leveraging|embracing))\b/iu;
export const SOFT_TRANSITION_OPENER = /^(?:however|finally|first|second|third|also)\b,?/iu;

export const EM_DASH = /—|\s–\s|\s--\s/gu;

export const CONTRACTION = new RegExp(
  `\\b(?:\\p{L}+n${APOS}t|\\p{L}+${APOS}(?:re|ve|ll|d|m)|(?:it|that|there|here|what|who|where|let|he|she)${APOS}s)\\b`,
  "giu",
);

/** Words and phrases the rewrite prompt tells the model to avoid. */
export const PROMPT_AVOID_LIST: readonly string[] = [
  "delve",
  "tapestry",
  "testament to",
  "in today's fast-paced world",
  "ever-evolving",
  "landscape (as a metaphor)",
  "realm",
  "navigate the complexities",
  "it's important to note",
  "plays a crucial role",
  "a myriad of",
  "plethora",
  "embark on a journey",
  "unlock the potential",
  "harness the power",
  "game-changer",
  "cutting-edge",
  "seamless",
  "multifaceted",
  "intricate",
  "holistic",
  "paramount",
  "pivotal",
  "crucial",
  "robust",
  "leverage",
  "utilize",
  "foster",
  "underscore",
  "showcase",
  "streamline",
  "elevate",
  "empower",
  "transformative",
  "revolutionize",
  "vibrant",
  "bustling",
  "meticulous",
  "invaluable",
  "beacon",
  "treasure trove",
  "shed light on",
  "dive into",
  "at its core",
  "in conclusion",
  "furthermore",
  "moreover",
  "additionally",
];

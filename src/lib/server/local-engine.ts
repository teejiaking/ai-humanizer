import { maskLocked, type LockedItem } from "../locks";
import { CONVERSATIONAL_STYLES, type StrengthId, type StyleId } from "../options";
import { isHeadingLine, isLikelyEnglish, normalizeNewlines, splitLinePrefix, splitSentences } from "../text";

/**
 * Rule-based rewriter used when no AI provider is configured. It removes the
 * most common machine-writing habits (stock phrases, filler, stiff transitions,
 * em dashes, missing contractions, run-on sentences) with conservative,
 * grammar-safe edits. English only.
 */

type Level = 0 | 1 | 2;
const LEVELS: Record<StrengthId, Level> = { quality: 0, balance: 1, enhanced: 2 };

type Rng = () => number;

interface Context {
  level: Level;
  formal: boolean;
  conversational: boolean;
  casual: boolean;
  simplify: boolean;
  rng: Rng;
}

/** Deterministic PRNG (mulberry32) so a seed reproduces the same rewrite. */
function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

function matchCase(source: string, replacement: string): string {
  if (!replacement) return replacement;
  const first = source.match(/\p{L}/u)?.[0];
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function articleFor(nextWord: string): "a" | "an" {
  const word = nextWord.toLowerCase();
  if (/^(?:hour|honest|honor|honour|heir)/.test(word)) return "an";
  if (/^(?:unique|unit|union|universal|university|uniform|usual|useful|user|utility|euro|one\b|once)/.test(word)) {
    return "a";
  }
  return /^[aeiou]/.test(word) ? "an" : "a";
}

type Replacement = readonly string[] | ((groups: string[], ctx: Context) => string | null);

interface PhraseRule {
  /** Regex source, matched case-insensitively between word boundaries. */
  pattern: string;
  plain: Replacement;
  /** Alternatives for Academic and Formal styles. Defaults to `plain`; `null` skips the rule. */
  formal?: Replacement | null;
  /** Minimum rewrite strength: 0 Quality, 1 Balance, 2 Enhanced. */
  level?: Level;
}

interface CompiledRule {
  re: RegExp;
  withArticle: boolean;
  rule: PhraseRule;
}

const APOS = "['’]";
/** Words that can follow "leverage" when it's a verb ("leverage the data"), not a noun ("financial leverage"). */
const DETERMINER =
  "the|a|an|our|their|its|this|these|those|your|his|her|my|existing|new|modern|advanced|data|technology|tools|ai|every|each|all|both|such|that|any|some|more|machine|digital|social|local|solid|strong|powerful|smart|automated|real-time|cloud|open-source";

const RULES: readonly PhraseRule[] = [
  // Filler that adds nothing.
  {
    pattern: `(?:it is|it${APOS}s) (?:important|worth|crucial|essential|vital) (?:to note|noting|mentioning|to mention|to remember|to recognize|to emphasize|to highlight) that|it should be noted that|it goes without saying that|needless to say,?`,
    plain: [""],
  },
  {
    pattern: `in today${APOS}s (?:(?:fast-paced|digital|modern|ever-changing|rapidly (?:changing|evolving)|interconnected|competitive|dynamic|tech-driven|data-driven) )*(?:world|age|era|landscape|society|market|environment|economy),`,
    plain: ["", "These days,", "Today,"],
    formal: ["", "Today,", "At present,"],
  },
  {
    pattern: `in today${APOS}s (?:(?:fast-paced|digital|modern|ever-changing|rapidly (?:changing|evolving)|interconnected|competitive|dynamic|tech-driven|data-driven) )*(?:world|age|era|landscape|society|market|environment|economy)`,
    plain: ["today", "these days", "now"],
    formal: ["today", "at present"],
  },
  // Wordy phrases.
  { pattern: "in order to", plain: ["to"] },
  { pattern: "due to the fact that|owing to the fact that|in light of the fact that", plain: ["because", "since"] },
  { pattern: "despite the fact that|in spite of the fact that", plain: ["although", "even though"] },
  { pattern: "at this point in time|at the present time", plain: ["now", "currently"], formal: ["currently", "at present"] },
  { pattern: "for the purpose of", plain: ["for"] },
  { pattern: "in the event that", plain: ["if"] },
  { pattern: "prior to", plain: ["before"] },
  { pattern: "with regards? to|in regards? to", plain: ["about", "on"], formal: ["regarding", "concerning"] },
  { pattern: "(?:is|are) able to|(?:has|have) the ability to", plain: ["can"] },
  { pattern: "a large number of", plain: ["many", "lots of"], formal: ["many"] },
  { pattern: "the vast majority of", plain: ["most", "nearly all"], formal: ["most"] },
  { pattern: "the majority of", plain: ["most"] },
  // Stock AI vocabulary.
  { pattern: "delve deeper into", plain: ["look more closely at", "dig deeper into"], formal: ["examine more closely"] },
  { pattern: "delve into", plain: ["dig into", "look at", "explore"], formal: ["examine", "explore"] },
  { pattern: "delves into", plain: ["digs into", "looks at", "explores"], formal: ["examines", "explores"] },
  { pattern: "delving into", plain: ["digging into", "looking at", "exploring"], formal: ["examining", "exploring"] },
  { pattern: "delved into", plain: ["dug into", "looked at", "explored"], formal: ["examined", "explored"] },
  { pattern: "a rich tapestry of", plain: ["a rich mix of", "a wide mix of"], formal: ["a rich mix of", "a diverse range of"] },
  { pattern: "tapestry of", plain: ["mix of", "blend of"] },
  { pattern: "(?:is|stands as|serves as) a (?:true |real |clear )?testament to", plain: ["shows", "proves"], formal: ["demonstrates", "reflects"] },
  { pattern: "are a (?:true |real |clear )?testament to", plain: ["show", "prove"], formal: ["demonstrate", "reflect"] },
  { pattern: "(?:was|were) a (?:true |real |clear )?testament to", plain: ["showed", "proved"], formal: ["demonstrated", "reflected"] },
  { pattern: "a (?:true |real |clear )?testament to", plain: ["proof of", "a sign of"], formal: ["evidence of"] },
  { pattern: "navigate the (?:complexities|intricacies) of", plain: ["deal with", "handle"], formal: ["address", "manage"] },
  { pattern: "navigates the (?:complexities|intricacies) of", plain: ["deals with", "handles"], formal: ["addresses", "manages"] },
  { pattern: "navigating the (?:complexities|intricacies) of", plain: ["dealing with", "handling"], formal: ["addressing", "managing"] },
  { pattern: "navigated the (?:complexities|intricacies) of", plain: ["dealt with", "handled"], formal: ["addressed", "managed"] },
  {
    pattern:
      "(?:(can|could|will|would|may|might|should|must|to) )?play (?:a|an) (?:crucial|pivotal|vital|key|significant|important|central|critical|essential|instrumental) role in",
    plain: (groups, ctx) => {
      const verb = groups[0] ? `${groups[0]} be` : "are";
      return `${verb} ${pick(ctx.formal ? ["central to", "essential to"] : ["key to", "central to"], ctx.rng)}`;
    },
  },
  {
    pattern: "plays (?:a|an) (?:crucial|pivotal|vital|key|significant|important|central|critical|essential|instrumental) role in",
    plain: ["is key to", "is central to"],
    formal: ["is central to", "is essential to"],
  },
  { pattern: "a myriad of", plain: ["many", "all sorts of"], formal: ["many", "a great many"] },
  { pattern: "myriad", plain: ["countless", "many"], formal: ["many", "countless"] },
  { pattern: "a plethora of", plain: ["plenty of", "a lot of"], formal: ["an abundance of", "a wealth of"] },
  { pattern: "embark(?:ed)? on a journey to", plain: ["set out to"] },
  { pattern: "embarks on a journey to", plain: ["sets out to"] },
  { pattern: "embarking on a journey to", plain: ["setting out to"] },
  { pattern: "embark on", plain: ["start", "begin", "take on"], formal: ["begin", "undertake"] },
  { pattern: "embarks on", plain: ["starts", "begins"], formal: ["begins", "undertakes"] },
  { pattern: "embarked on", plain: ["started", "began"], formal: ["began", "undertook"] },
  { pattern: "embarking on", plain: ["starting", "beginning"], formal: ["beginning", "undertaking"] },
  { pattern: "unlock the (?:full |true )?potential of", plain: ["get the most out of", "make the most of"], formal: ["realize the potential of", "make full use of"] },
  { pattern: "unlocks the (?:full |true )?potential of", plain: ["gets the most out of", "makes the most of"], formal: ["realizes the potential of", "makes full use of"] },
  { pattern: "unlocking the (?:full |true )?potential of", plain: ["getting the most out of", "making the most of"], formal: ["realizing the potential of"] },
  {
    pattern: "unlock (your|their|its|our) (?:full |true )?potential",
    plain: (groups, ctx) => (ctx.formal ? `realize ${groups[0]} full potential` : `reach ${groups[0]} full potential`),
  },
  { pattern: "(?:harness|unleash) the (?:full |true )?power of", plain: ["use", "tap into", "make use of"], formal: ["use", "draw on"] },
  { pattern: "(?:harnesses|unleashes) the (?:full |true )?power of", plain: ["uses", "taps into"], formal: ["uses", "draws on"] },
  { pattern: "(?:harnessing|unleashing) the (?:full |true )?power of", plain: ["using", "tapping into"], formal: ["using", "drawing on"] },
  { pattern: "a game[- ]changer", plain: ["a big deal", "a major shift", "a real breakthrough"], formal: ["a major advance", "a significant shift"] },
  { pattern: "game[- ]changing", plain: ["major", "far-reaching"], formal: ["far-reaching", "major"] },
  { pattern: "cutting[- ]edge", plain: ["advanced", "modern"] },
  { pattern: "seamlessly", plain: ["smoothly", "easily"], formal: ["smoothly", "efficiently"] },
  { pattern: "seamless", plain: ["smooth", "easy"], formal: ["smooth", "efficient"] },
  { pattern: "ever[- ](?:evolving|changing)", plain: ["changing", "fast-changing", "constantly changing"], formal: ["changing", "evolving"] },
  { pattern: "in the realm of(?! possibilit)", plain: ["in the world of", "in the field of"], formal: ["in the field of"] },
  { pattern: "the realm of(?! possibilit)", plain: ["the world of", "the field of"], formal: ["the field of", "the domain of"] },
  { pattern: "a beacon of", plain: ["a model of", "a symbol of"], formal: ["a model of", "an example of"] },
  { pattern: "treasure trove of", plain: ["wealth of", "goldmine of"], formal: ["wealth of", "rich source of"] },
  { pattern: "shed (?:some |new )?light on", plain: ["explain", "clarify"], formal: ["clarify", "explain"] },
  { pattern: "sheds (?:some |new )?light on", plain: ["explains", "clarifies"], formal: ["clarifies", "explains"] },
  { pattern: "shedding (?:some |new )?light on", plain: ["explaining", "clarifying"], formal: ["clarifying", "explaining"] },
  { pattern: `let${APOS}s dive (?:deep |deeper )?into`, plain: ["let's look at", "let's get into"], formal: ["consider"] },
  { pattern: "dive (?:deep |deeper )into", plain: ["look closely at", "dig into"], formal: ["examine closely"] },
  { pattern: "dive into", plain: ["look at", "get into", "dig into"], formal: ["examine", "explore"] },
  { pattern: "a deep[- ]dive into", plain: ["a close look at", "a detailed look at"], formal: ["a detailed examination of", "a close look at"] },
  { pattern: "at its core,", plain: ["basically,", "at heart,"], formal: ["fundamentally,", "at heart,"] },
  { pattern: "at its core", plain: ["at heart", "fundamentally"], formal: ["fundamentally", "at heart"] },
  { pattern: "in essence,", plain: ["basically,", "in short,"], formal: ["in short,", "essentially,"], level: 1 },
  { pattern: "in essence", plain: ["essentially", "basically"], formal: ["essentially"], level: 1 },
  // Balance and Enhanced: replace overused single words.
  {
    pattern: `(it is|it${APOS}s) crucial (to|that)`,
    plain: (groups) => `${groups[0]} important ${groups[1]}`,
    level: 1,
  },
  { pattern: "crucial", plain: ["key", "important"], formal: ["essential", "important", "critical"], level: 1 },
  { pattern: "pivotal", plain: ["key", "central", "decisive"], formal: ["central", "decisive", "key"], level: 1 },
  { pattern: "robust", plain: ["strong", "solid"], formal: ["strong", "sound", "reliable"], level: 1 },
  { pattern: `leverage(?= (?:${DETERMINER})\\b)`, plain: ["use", "draw on", "make use of"], formal: ["use", "draw on", "employ"], level: 1 },
  { pattern: `leverages(?= (?:${DETERMINER})\\b)`, plain: ["uses", "draws on"], formal: ["uses", "draws on", "employs"], level: 1 },
  { pattern: `leveraged(?= (?:${DETERMINER})\\b)`, plain: ["used", "drew on"], formal: ["used", "drew on", "employed"], level: 1 },
  { pattern: `leveraging(?= (?:${DETERMINER})\\b)`, plain: ["using", "drawing on"], formal: ["using", "drawing on", "employing"], level: 1 },
  { pattern: "utili[sz]ation", plain: ["use"] },
  { pattern: "utili[sz]es", plain: ["uses"] },
  { pattern: "utili[sz]ed", plain: ["used"] },
  { pattern: "utili[sz]ing", plain: ["using"] },
  { pattern: "utili[sz]e", plain: ["use"] },
  {
    pattern: "foster(?! (?:care|parent|parents|child|children|home|homes|family|families|kid|kids|mother|father|dog|dogs|cat|cats))",
    plain: ["encourage", "support"],
    formal: ["promote", "encourage"],
    level: 1,
  },
  { pattern: "fosters", plain: ["encourages", "supports"], formal: ["promotes", "encourages"], level: 1 },
  { pattern: "fostered", plain: ["encouraged", "supported"], formal: ["promoted", "encouraged"], level: 1 },
  { pattern: "fostering(?! (?:care|parent|parents|child|children|home|homes|family|families))", plain: ["encouraging", "supporting"], formal: ["promoting", "encouraging"], level: 1 },
  { pattern: "streamline", plain: ["simplify", "speed up"], formal: ["simplify"], level: 1 },
  { pattern: "streamlines", plain: ["simplifies", "speeds up"], formal: ["simplifies"], level: 1 },
  { pattern: "streamlined", plain: ["simplified"], level: 1 },
  { pattern: "streamlining", plain: ["simplifying", "speeding up"], formal: ["simplifying"], level: 1 },
  { pattern: "underscores(?= (?:the|how|that|its|their|our|this|these|a|an|why|what)\\b)", plain: ["highlights", "shows"], formal: ["highlights", "emphasizes"], level: 1 },
  { pattern: "underscore(?= (?:the|how|that|its|their|our|this|these|a|an|why|what)\\b)", plain: ["highlight", "show"], formal: ["highlight", "emphasize"], level: 1 },
  { pattern: "underscored(?= (?:the|how|that|its|their|our|this|these|a|an|why|what)\\b)", plain: ["highlighted", "showed"], formal: ["highlighted", "emphasized"], level: 1 },
  { pattern: "underscoring(?= (?:the|how|that|its|their|our|this|these|a|an|why|what)\\b)", plain: ["highlighting", "showing"], formal: ["highlighting", "emphasizing"], level: 1 },
  { pattern: "showcases(?= (?:the|a|an|its|their|our|how|his|her|your|this|these)\\b)", plain: ["shows", "highlights"], level: 1 },
  { pattern: "showcased(?= (?:the|a|an|its|their|our|how|his|her|your|this|these)\\b)", plain: ["showed", "highlighted"], level: 1 },
  { pattern: "showcasing(?= (?:the|a|an|its|their|our|how|his|her|your|this|these)\\b)", plain: ["showing", "highlighting"], level: 1 },
  { pattern: "to showcase", plain: ["to show", "to highlight"], level: 1 },
  { pattern: "multi-?faceted", plain: ["complex", "many-sided"], level: 1 },
  { pattern: "intricate", plain: ["complex", "detailed"], level: 1 },
  { pattern: "intricacies", plain: ["details", "fine points"], level: 1 },
  { pattern: "meticulously", plain: ["carefully", "thoroughly"], level: 1 },
  { pattern: "meticulous", plain: ["careful", "thorough"], level: 1 },
  { pattern: "comprehensive", plain: ["thorough", "complete", "full"], formal: ["thorough", "complete", "extensive"], level: 1 },
  { pattern: "transformative", plain: ["major", "far-reaching"], formal: ["far-reaching", "significant"], level: 1 },
  { pattern: "revolutioni[sz]e", plain: ["change", "reshape"], formal: ["reshape", "transform"], level: 1 },
  { pattern: "revolutioni[sz]es", plain: ["changes", "reshapes"], formal: ["reshapes", "transforms"], level: 1 },
  { pattern: "revolutioni[sz]ed", plain: ["changed", "reshaped"], formal: ["reshaped", "transformed"], level: 1 },
  { pattern: "revolutioni[sz]ing", plain: ["changing", "reshaping"], formal: ["reshaping", "transforming"], level: 1 },
  { pattern: "elevate", plain: ["improve", "raise", "lift"], formal: ["improve", "raise"], level: 1 },
  { pattern: "elevates", plain: ["improves", "raises", "lifts"], formal: ["improves", "raises"], level: 1 },
  { pattern: "elevating", plain: ["improving", "raising", "lifting"], formal: ["improving", "raising"], level: 1 },
  {
    pattern: "empower(s)? (\\p{L}+) to",
    plain: (groups, ctx) => (ctx.formal ? `enable${groups[0] ?? ""} ${groups[1]} to` : `help${groups[0] ?? ""} ${groups[1]}`),
    level: 1,
  },
  { pattern: "boasts", plain: ["has", "offers"], formal: ["has", "offers", "features"], level: 1 },
  { pattern: "vibrant", plain: ["lively"], level: 1 },
  { pattern: "bustling", plain: ["busy", "lively"], formal: ["busy", "active"], level: 1 },
  { pattern: "nestled", plain: ["tucked", "set"], formal: ["located", "situated"], level: 1 },
  { pattern: "invaluable", plain: ["very useful"], formal: ["extremely valuable", "indispensable"], level: 1 },
  { pattern: "commendable", plain: ["impressive", "admirable"], formal: ["admirable", "praiseworthy"], level: 1 },
  { pattern: "noteworthy", plain: ["notable", "striking"], formal: ["notable"], level: 1 },
  { pattern: "is paramount", plain: ["matters most", "comes first"], formal: ["is essential", "is critical"], level: 1 },
  { pattern: "are paramount", plain: ["matter most", "come first"], formal: ["are essential", "are critical"], level: 1 },
  { pattern: "of paramount importance", plain: ["extremely important", "essential"], formal: ["essential", "critically important"], level: 1 },
  { pattern: "paramount", plain: ["top", "main"], formal: ["primary", "foremost"], level: 1 },
  { pattern: "numerous", plain: ["many"], level: 1 },
  { pattern: "subsequently", plain: ["later"], level: 1 },
  { pattern: "facilitate", plain: ["ease", "help"], formal: ["enable", "support"], level: 1 },
  { pattern: "facilitates", plain: ["eases", "helps"], formal: ["enables", "supports"], level: 1 },
  { pattern: "facilitated", plain: ["eased", "helped"], formal: ["enabled", "supported"], level: 1 },
  { pattern: "facilitating", plain: ["easing", "helping"], formal: ["enabling", "supporting"], level: 1 },
  { pattern: "commence", plain: ["start", "begin"], formal: ["begin", "start"], level: 1 },
  { pattern: "commences", plain: ["starts", "begins"], formal: ["begins", "starts"], level: 1 },
  { pattern: "commenced", plain: ["started", "began"], formal: ["began", "started"], level: 1 },
  { pattern: "commencing", plain: ["starting", "beginning"], formal: ["beginning", "starting"], level: 1 },
  { pattern: "endeavou?r to", plain: ["try to", "aim to"], formal: ["strive to", "seek to"], level: 1 },
  { pattern: "endeavou?rs", plain: ["efforts", "attempts"], formal: ["efforts", "undertakings"], level: 1 },
  { pattern: "endeavou?r", plain: ["effort", "attempt"], formal: ["effort", "undertaking"], level: 1 },
  { pattern: "the aforementioned (\\p{L}+)", plain: (groups) => `the ${groups[0]} mentioned above`, level: 1 },
  { pattern: "a (?:wide|broad) (?:range|array|variety|spectrum) of", plain: ["all kinds of", "a range of"], formal: ["a range of", "a variety of"], level: 1 },
  { pattern: "ensure that", plain: ["make sure", "make sure that"], formal: null, level: 1 },
  { pattern: "ensures that", plain: ["makes sure", "makes sure that"], formal: null, level: 1 },
  { pattern: "ensured that", plain: ["made sure", "made sure that"], formal: null, level: 1 },
  { pattern: "ensuring that", plain: ["making sure", "making sure that"], formal: null, level: 1 },
  { pattern: "enhancements", plain: ["improvements"], level: 1 },
  { pattern: "enhancement", plain: ["improvement"], level: 1 },
  { pattern: "enhances", plain: ["improves", "boosts"], formal: ["improves", "strengthens"], level: 1 },
  { pattern: "enhanced", plain: ["improved"], formal: ["improved", "strengthened"], level: 1 },
  { pattern: "enhancing", plain: ["improving", "boosting"], formal: ["improving", "strengthening"], level: 1 },
  { pattern: "enhance", plain: ["improve", "boost"], formal: ["improve", "strengthen"], level: 1 },
  {
    pattern:
      "(digital|business|tech|technology|technological|competitive|educational|healthcare|marketing|media|political|economic|regulatory|financial|AI|current|modern|global|corporate|retail|cultural|social|changing|evolving|shifting|fast-changing) landscape",
    plain: (groups, ctx) => `${groups[0]} ${pick(ctx.formal ? ["environment", "field"] : ["world", "scene"], ctx.rng)}`,
    level: 1,
  },
  { pattern: "stands as a", plain: ["is a", "remains a"], level: 1 },
  { pattern: "paradigm shift", plain: ["major shift", "fundamental change"], level: 1 },
  { pattern: "key takeaways", plain: ["main points", "lessons"], formal: ["main points", "key points"], level: 1 },
  { pattern: "key takeaway", plain: ["main point", "lesson"], formal: ["main point", "key point"], level: 1 },
  {
    pattern: `(?:it is|it${APOS}s) (?:essential|vital|imperative) to`,
    plain: ["it's important to", "you need to"],
    formal: ["it is important to"],
    level: 1,
  },
  { pattern: "pave the way for", plain: ["open the door to", "make room for"], formal: ["lay the groundwork for"], level: 1 },
  { pattern: "paves the way for", plain: ["opens the door to", "makes room for"], formal: ["lays the groundwork for"], level: 1 },
  { pattern: "paved the way for", plain: ["opened the door to", "made room for"], formal: ["laid the groundwork for"], level: 1 },
  { pattern: "paving the way for", plain: ["opening the door to", "making room for"], formal: ["laying the groundwork for"], level: 1 },
  { pattern: "bolster", plain: ["strengthen", "support", "boost"], formal: ["strengthen", "reinforce"], level: 1 },
  { pattern: "bolsters", plain: ["strengthens", "supports", "boosts"], formal: ["strengthens", "reinforces"], level: 1 },
  { pattern: "bolstered", plain: ["strengthened", "supported", "boosted"], formal: ["strengthened", "reinforced"], level: 1 },
  { pattern: "bolstering", plain: ["strengthening", "supporting", "boosting"], formal: ["strengthening", "reinforcing"], level: 1 },
  { pattern: "spearhead", plain: ["lead", "drive"], level: 1 },
  { pattern: "spearheads", plain: ["leads", "drives"], level: 1 },
  { pattern: "spearheaded", plain: ["led", "drove"], level: 1 },
  { pattern: "spearheading", plain: ["leading", "driving"], level: 1 },
  { pattern: "resonates with", plain: ["connects with", "appeals to"], formal: ["appeals to", "connects with"], level: 1 },
  { pattern: "resonate with", plain: ["connect with", "appeal to"], formal: ["appeal to", "connect with"], level: 1 },
  { pattern: "resonated with", plain: ["connected with", "appealed to"], formal: ["appealed to", "connected with"], level: 1 },
  { pattern: "resonating with", plain: ["connecting with", "appealing to"], formal: ["appealing to", "connecting with"], level: 1 },
  { pattern: "holistic", plain: ["well-rounded", "all-around"], formal: ["integrated", "broad"], level: 1 },
  { pattern: "kaleidoscope of", plain: ["mix of", "medley of"], level: 1 },
  { pattern: "labyrinth of", plain: ["maze of", "tangle of"], level: 1 },
  { pattern: "labyrinthine", plain: ["maze-like", "convoluted"], level: 1 },
  { pattern: "symphony of", plain: ["blend of", "mix of"], level: 1 },
  { pattern: "unwavering", plain: ["steady", "firm"], formal: ["steadfast", "firm"], level: 1 },
  { pattern: "indelible", plain: ["lasting", "permanent"], level: 1 },
  // Enhanced only.
  { pattern: "innovative", plain: ["new", "inventive", "fresh"], formal: ["novel", "inventive"], level: 2 },
  { pattern: "groundbreaking", plain: ["pioneering", "breakthrough"], formal: ["pioneering"], level: 2 },
  { pattern: "unparalleled", plain: ["unmatched", "unrivaled"], formal: ["unmatched", "exceptional"], level: 2 },
  { pattern: "captivating", plain: ["gripping", "engaging"], formal: ["engaging", "compelling"], level: 2 },
  { pattern: "serves as", plain: ["acts as", "works as"], formal: null, level: 2 },
  { pattern: "serve as", plain: ["act as", "work as"], formal: null, level: 2 },
  { pattern: "a catalyst for", plain: ["a driver of", "a spark for"], formal: ["a driver of", "an impetus for"], level: 2 },
];

/** Phrases that already start with "a"/"an" or whose replacements depend on captures skip article fixing. */
function compile(rule: PhraseRule): CompiledRule {
  const startsWithArticle = /^(?:a|an)\b/.test(rule.pattern);
  const usesFunction = typeof rule.plain === "function";
  const withArticle = !startsWithArticle && !usesFunction;
  // Letter/number boundaries instead of \b, so patterns may end in punctuation such as ",".
  const body = `(?<![\\p{L}\\p{N}])(?:${rule.pattern})(?![\\p{L}\\p{N}])`;
  const source = withArticle ? `(\\b(?:a|an)\\s+)?${body}` : body;
  return { re: new RegExp(source, "giu"), withArticle, rule };
}

const COMPILED_RULES: readonly CompiledRule[] = RULES.map(compile);

function applyPhraseRules(sentence: string, ctx: Context): string {
  let result = sentence;
  for (const { re, withArticle, rule } of COMPILED_RULES) {
    if ((rule.level ?? 0) > ctx.level) continue;
    const replacement = ctx.formal && rule.formal !== undefined ? rule.formal : rule.plain;
    if (replacement === null) continue;
    re.lastIndex = 0;
    result = result.replace(re, (match: string, ...rest: unknown[]) => {
      const groups = rest.slice(0, -2).map((group) => (typeof group === "string" ? group : ""));
      const article = withArticle ? groups.shift() : "";
      const phrase = article ? match.slice(article.length) : match;

      let next: string | null;
      if (typeof replacement === "function") {
        next = replacement(groups.map((group) => group || ""), ctx);
        if (next === null) return match;
        next = next.replace(/\s{2,}/g, " ");
      } else {
        next = pick(replacement, ctx.rng);
      }
      next = matchCase(phrase, next);

      if (article) {
        if (!next) return article.trimEnd();
        const fixed = articleFor(next);
        const articleText = /^A/.test(article) ? fixed.charAt(0).toUpperCase() + fixed.slice(1) : fixed;
        // Keep the article's capitalization and lowercase the replacement after it.
        return `${articleText} ${next.charAt(0).toLowerCase()}${next.slice(1)}`;
      }
      return next;
    });
  }
  return result;
}

const NOT_ONLY =
  /\bnot only(?! (?:does|do|did|is|are|was|were|can|could|will|would|has|have|had|should)\b) ((?:(?!\bbut\b)[^.!?;:\uE000])+?),? but also\b/giu;

function applyNotOnly(sentence: string, ctx: Context): string {
  if (ctx.level < 1) return sentence;
  return sentence.replace(NOT_ONLY, (_match, first: string) => `${first.trim()} and`);
}

interface TransitionRule {
  re: RegExp;
  plain: readonly string[];
  formal: readonly string[];
  casual?: readonly string[];
  /** Chance of dropping the transition entirely, per strength level. */
  drop: readonly [number, number, number];
  /** Minimum strength level for the rule. */
  level?: Level;
}

const TRANSITIONS: readonly TransitionRule[] = [
  {
    re: /^(?:furthermore|moreover|additionally|in addition|what['’]s more),\s*/iu,
    plain: ["Also, ", "On top of that, ", "Beyond that, "],
    casual: ["Plus, ", "Also, ", "On top of that, "],
    formal: ["Also, ", "Beyond this, ", "Further, "],
    drop: [0.25, 0.45, 0.6],
  },
  {
    re: /^(?:consequently|as a result),\s*/iu,
    plain: ["So ", "Because of this, ", "As a result, "],
    formal: ["As a result, ", "For this reason, "],
    drop: [0, 0, 0],
  },
  {
    re: /^(?:therefore|thus|hence),?\s+/iu,
    plain: ["So ", "That's why "],
    formal: ["For this reason, ", "As a result, "],
    drop: [0, 0, 0],
  },
  {
    re: /^ultimately,\s*/iu,
    plain: ["In the end, ", "When all is said and done, "],
    formal: ["In the end, ", "Finally, "],
    drop: [0.2, 0.35, 0.5],
  },
  {
    re: /^(?:in conclusion|in summary|to summarize|to sum up|in closing),\s*/iu,
    plain: ["All in all, ", "In the end, ", "So, "],
    formal: ["To conclude, ", "Taken together, ", "In closing, "],
    drop: [0.2, 0.35, 0.5],
  },
  {
    re: /^overall,\s*/iu,
    plain: ["All in all, ", "On the whole, "],
    formal: ["On the whole, ", "Taken together, "],
    drop: [0.2, 0.35, 0.5],
  },
  { re: /^(?:notably|importantly|crucially|significantly|indeed),\s*/iu, plain: [""], formal: [""], drop: [1, 1, 1] },
  {
    re: /^(?:nevertheless|nonetheless),\s*/iu,
    plain: ["Still, ", "Even so, "],
    formal: ["Even so, ", "Still, "],
    drop: [0, 0, 0],
  },
  {
    re: /^subsequently,\s*/iu,
    plain: ["Later, ", "After that, "],
    formal: ["Later, ", "After this, "],
    drop: [0, 0, 0],
  },
  { re: /^first and foremost,\s*/iu, plain: ["First, ", "To start, "], formal: ["First, ", "Above all, "], drop: [0, 0, 0] },
  { re: /^firstly,\s*/iu, plain: ["First, "], formal: ["First, "], drop: [0, 0, 0] },
  { re: /^secondly,\s*/iu, plain: ["Second, "], formal: ["Second, "], drop: [0, 0, 0] },
  { re: /^thirdly,\s*/iu, plain: ["Third, "], formal: ["Third, "], drop: [0, 0, 0] },
  { re: /^lastly,\s*/iu, plain: ["Finally, ", "Last, "], formal: ["Finally, "], drop: [0, 0, 0] },
  {
    re: /^(?:similarly|likewise),\s*/iu,
    plain: ["In the same way, "],
    formal: ["In the same way, ", "Likewise, "],
    drop: [0, 0.2, 0.3],
  },
  { re: /^however,\s*/iu, plain: ["But ", "Still, "], formal: ["However, "], drop: [0, 0, 0], level: 2 },
];

function applyTransition(sentence: string, ctx: Context): string {
  const lead = sentence.match(/^["'“‘(]*/u)?.[0] ?? "";
  const body = sentence.slice(lead.length);
  for (const rule of TRANSITIONS) {
    if ((rule.level ?? 0) > ctx.level) continue;
    const match = body.match(rule.re);
    if (!match) continue;
    const rest = body.slice(match[0].length);
    if (!rest.trim()) return sentence;
    if (ctx.rng() < rule.drop[ctx.level]) return lead + capitalizeFirst(rest);
    const options = ctx.formal ? rule.formal : ctx.casual && rule.casual ? rule.casual : rule.plain;
    const replacement = pick(options, ctx.rng);
    // "So the results..." needs a lowercase continuation; "Also, the results..." keeps the original casing.
    const continuation = replacement && !/,\s*$/.test(replacement) ? lowercaseFirstWord(rest) : rest;
    return lead + replacement + continuation;
  }
  return sentence;
}

function lowercaseFirstWord(text: string): string {
  // Leave acronyms, "I", and proper-looking words (capital letter not at the start, e.g. "McDonald") alone.
  const word = text.match(/^\p{L}[\p{L}'’-]*/u)?.[0];
  if (!word || word === "I" || /^\p{Lu}{2,}/u.test(word) || /\p{Lu}/u.test(word.slice(1))) return text;
  const COMMON = /^(?:the|a|an|this|that|these|those|it|its|we|our|they|their|there|you|your|he|his|she|her|many|most|some|each|every|all|in|on|at|by|for|with|without|as|if|when|while|because|although|since|to|one|more|less|such|no|not|both|several|other|another|companies|people|businesses|organizations|students|users|researchers|teams)$/iu;
  return COMMON.test(word) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

const CONTRACTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(do|does|did|is|are|was|were|has|have|had|would|should|could) not\b(?! only\b)/giu, "$1n't"],
  [/\bwill not\b(?! only\b)/giu, "won't"],
  [/\bcannot\b(?! only\b)/giu, "can't"],
  // Skip "what it is", "how it is" and similar, where the verb ends a clause ("What it is matters").
  [
    /(?<!\b(?:what|whatever|how|however|who|whoever|where|wherever) )\b(it|that|there|here) is(?= [\p{L}\p{N}"“\uE000])(?! not\b)/giu,
    "$1's",
  ],
  [/\b(you|we|they) are(?= [\p{L}\p{N}"“\uE000])(?! not\b)/giu, "$1're"],
  [/\bI am(?= [\p{L}\p{N}"“\uE000])(?! not\b)/gu, "I'm"],
  [/\b(I|you|we|they) will(?= [\p{L}\p{N}"“\uE000])(?! not\b)/giu, "$1'll"],
  [
    /\b(I|you|we|they) have(?= (?:been|seen|done|made|had|got|gotten|found|become|learned|built|created|shown|tried|used|worked|started|noticed|heard|read|written|spent|taken|given|known|grown|come|gone|decided|chosen)\b)/giu,
    "$1've",
  ],
];

function applyContractions(sentence: string, ctx: Context): string {
  const chance = [0.5, 0.75, 0.9][ctx.level];
  let result = sentence;
  for (const [re, template] of CONTRACTIONS) {
    re.lastIndex = 0;
    result = result.replace(re, (match: string, group?: unknown) => {
      if (match === match.toUpperCase() && /\p{Lu}{2,}/u.test(match)) return match; // keep ALL CAPS
      if (ctx.rng() >= chance) return match;
      if (template.startsWith("$1")) {
        const head = typeof group === "string" ? group : "";
        return head + template.slice(2);
      }
      return matchCase(match, template);
    });
  }
  return result;
}

const DASH = /\s*—\s*|\s+–\s+|\s+--\s+/gu;
const CLAUSE_START = /^(?:it|this|that|they|we|you|he|she|i|there|these|those)\s/iu;

function applyDashes(sentence: string): string {
  const parts = sentence.split(DASH);
  if (parts.length === 1) return sentence;
  if (parts.length === 2) {
    const [before, after] = parts;
    if (!after.trim()) return before;
    if (CLAUSE_START.test(after) && !/[,;:]$/.test(before)) {
      const ended = /[.!?]$/.test(before) ? before : `${before}.`;
      return `${ended} ${capitalizeFirst(after)}`;
    }
    return `${before}, ${after}`;
  }
  if (parts.length === 3 && parts.every((part) => part.trim())) {
    const [before, middle, after] = parts;
    // A dashed aside that contains commas reads better in parentheses.
    if (middle.includes(",")) return `${before} (${middle})${/^[,.;:!?]/.test(after) ? "" : " "}${after}`;
  }
  return parts.filter((part) => part.trim()).join(", ");
}

const SPLIT_BUT = /, but (?=\p{L})/gu;
const SPLIT_SO = /, so (?=\p{L})/gu;
const SPLIT_AND =
  /, and (?=(?:it|this|that|these|those|they|we|you|he|she|I|there|the|many|most|some|each|every|its|their|our|his|her)\s)/gu;
const SPLIT_SEMICOLON = /; (?=\p{L})/gu;

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function splitLongSentence(sentence: string, ctx: Context): string[] {
  const chance = ctx.simplify ? [0.6, 0.85, 1][ctx.level] : [0, 0.55, 0.85][ctx.level];
  const limit = ctx.simplify ? 18 : ctx.level === 2 ? 22 : 24;
  if (wordCount(sentence) <= limit || ctx.rng() >= chance) return [sentence];

  interface Candidate {
    index: number;
    length: number;
    next: (rest: string) => string;
  }
  const candidates: Candidate[] = [];
  const collect = (re: RegExp, next: (rest: string) => string) => {
    re.lastIndex = 0;
    for (const match of sentence.matchAll(re)) candidates.push({ index: match.index, length: match[0].length, next });
  };
  collect(SPLIT_SEMICOLON, (rest) => capitalizeFirst(rest));
  collect(SPLIT_AND, (rest) => (ctx.casual ? `And ${rest}` : capitalizeFirst(rest)));
  if (!ctx.formal) {
    collect(SPLIT_BUT, (rest) => `But ${rest}`);
    collect(SPLIT_SO, (rest) => `So ${rest}`);
  }

  const total = wordCount(sentence);
  let best: Candidate | null = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const left = sentence.slice(0, candidate.index);
    const right = sentence.slice(candidate.index + candidate.length);
    const leftWords = wordCount(left);
    const rightWords = wordCount(right);
    if (leftWords < 6 || rightWords < 6) continue;
    const distance = Math.abs(leftWords - total / 2);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  if (!best) return [sentence];

  const left = sentence.slice(0, best.index).replace(/[,;:\s]+$/u, "");
  const right = best.next(sentence.slice(best.index + best.length));
  return [`${left}.`, right];
}

function capitalizeFirst(text: string): string {
  const index = text.search(/[\p{L}\uE000]/u);
  if (index < 0 || text.charAt(index) === "\uE000") return text;
  return text.slice(0, index) + text.charAt(index).toUpperCase() + text.slice(index + 1);
}

function startsWithUppercase(text: string): boolean {
  const first = text.match(/[\p{L}\uE000]/u)?.[0];
  return !!first && first !== "\uE000" && first === first.toUpperCase() && first !== first.toLowerCase();
}

function cleanUp(sentence: string): string {
  return sentence
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/,([.;:!?])/g, "$1")
    .replace(/^[\s,;:]+/u, "")
    .trim();
}

function rewriteSentence(sentence: string, ctx: Context): string[] {
  const upper = startsWithUppercase(sentence);
  let result = applyPhraseRules(sentence, ctx);
  result = applyNotOnly(result, ctx);
  result = cleanUp(result);
  result = applyTransition(result, ctx);
  result = applyDashes(result);
  if (ctx.conversational) result = applyContractions(result, ctx);
  result = cleanUp(result);
  if (!result) return [];
  if (upper) result = capitalizeFirst(result);
  return splitLongSentence(result, ctx).flatMap((part) => {
    if (!ctx.simplify || ctx.level < 2) return [part];
    return splitLongSentence(part, ctx);
  });
}

function rewriteLine(line: string, ctx: Context): string {
  if (!line.trim() || isHeadingLine(line)) return line;
  const { prefix, body } = splitLinePrefix(line);
  const sentences = splitSentences(body).flatMap((sentence) => rewriteSentence(sentence, ctx));
  return prefix + sentences.join(" ");
}

export interface LocalRewriteOptions {
  style: StyleId;
  strength: StrengthId;
  locked: readonly LockedItem[];
  seed: number;
}

export interface LocalRewriteResult {
  output: string;
  warnings: string[];
}

export function localHumanize(text: string, options: LocalRewriteOptions): LocalRewriteResult {
  const warnings: string[] = [];
  const source = normalizeNewlines(text);
  if (!isLikelyEnglish(source)) {
    warnings.push("The built-in engine only rewrites English. Configure an AI provider for other languages.");
  }
  if (options.style === "expand") {
    warnings.push("Expand needs an AI provider, so the built-in engine applied a standard rewrite.");
  }

  const ctx: Context = {
    level: LEVELS[options.strength],
    formal: options.style === "academic" || options.style === "formal",
    conversational: CONVERSATIONAL_STYLES.has(options.style),
    casual: options.style === "informal" || options.style === "blog",
    simplify: options.style === "simplify",
    rng: createRng(options.seed),
  };

  const { masked, restore } = maskLocked(source, options.locked);
  const rewritten = masked
    .split("\n")
    .map((line) => rewriteLine(line, ctx))
    .join("\n");
  return { output: restore(rewritten).trim(), warnings };
}

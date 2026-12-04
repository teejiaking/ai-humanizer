import "server-only";

import { analyzeText, describeIssues } from "../analysis";
import { containsLocked, findMissing, lockedItemsFor, type LockedItem } from "../locks";
import { CONVERSATIONAL_STYLES, type StrengthId, type StyleId } from "../options";
import { countWords, normalizeNewlines } from "../text";
import { chunkText, joinChunks, mapWithConcurrency } from "./chunking";
import { getProviderConfig } from "./config";
import { localHumanize } from "./local-engine";
import { buildSystemPrompt, buildUserMessage, cleanModelOutput } from "./prompts";
import { complete, ProviderError } from "./providers";

export interface HumanizeInput {
  text: string;
  style: StyleId;
  strength: StrengthId;
  keywords: readonly string[];
  lockCitations: boolean;
  /** 1 for a fresh rewrite. 2 or more when Autopilot refines its previous draft, which is passed as `text`. */
  pass: number;
  seed: number;
}

export interface HumanizeResult {
  output: string;
  engine: "ai" | "local";
  warnings: string[];
  /** Locked keywords or citations that didn't survive the rewrite. */
  missing: string[];
}

/** Parallel model calls per request. */
const CONCURRENCY = 4;
/** Total time for model calls, kept under the route's 60-second limit. */
const BUDGET_MS = 55_000;
/** Leave enough time for one more call before retrying a chunk that lost locked text. */
const LOCK_RETRY_MIN_MS = 15_000;

function lengthWarning(input: string, output: string, style: StyleId): string | null {
  const before = countWords(input);
  const after = countWords(output);
  if (before < 40) return null;
  const ratio = after / before;
  const min = style === "simplify" ? 0.3 : 0.45;
  const max = style === "expand" ? 3 : 2;
  if (ratio < min) return "The rewrite is much shorter than your text. Check that nothing important was dropped.";
  if (ratio > max) return "The rewrite is much longer than your text. Check that nothing was added.";
  return null;
}

export async function humanize(input: HumanizeInput, signal: AbortSignal): Promise<HumanizeResult> {
  const text = normalizeNewlines(input.text).trim();
  const locked = lockedItemsFor(text, input.keywords, input.lockCitations);
  const refining = input.pass > 1;
  const config = getProviderConfig();

  if (config.kind === "local") {
    const { output, warnings } = localHumanize(text, {
      style: input.style,
      strength: refining ? "enhanced" : input.strength,
      locked,
      seed: input.seed,
    });
    // Masking protects locked text, but verify anyway.
    const missing = findMissing(locked, text, output).map((item) => item.value);
    return { output, engine: "local", warnings, missing };
  }

  const issues = refining
    ? describeIssues(analyzeText(text), { conversational: CONVERSATIONAL_STYLES.has(input.style) })
    : undefined;
  // Autopilot asked to refine a draft that has nothing left to fix.
  if (issues && issues.length === 0) return { output: text, engine: "ai", warnings: [], missing: [] };

  const deadline = Date.now() + BUDGET_MS;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal.aborted) onAbort();
  signal.addEventListener("abort", onAbort, { once: true });

  try {
    const chunks = chunkText(text);
    const missingAll: LockedItem[] = [];

    const outputs = await mapWithConcurrency(chunks, CONCURRENCY, async (chunk) => {
      const chunkLocked = locked.filter((item) => containsLocked(chunk.text, item));
      const attempt = async (missing?: LockedItem[]) => {
        const raw = await complete(config, {
          system: buildSystemPrompt({ style: input.style, strength: input.strength, locked: chunkLocked, issues, missing }),
          user: buildUserMessage(chunk.text),
          signal: controller.signal,
          deadline,
        });
        const cleaned = cleanModelOutput(raw);
        if (!cleaned) throw new ProviderError("empty", "The AI provider returned an empty rewrite.");
        return cleaned;
      };

      let output = await attempt();
      let missing = findMissing(chunkLocked, chunk.text, output);
      if (missing.length > 0 && deadline - Date.now() > LOCK_RETRY_MIN_MS) {
        const retry = await attempt(missing);
        const retryMissing = findMissing(chunkLocked, chunk.text, retry);
        if (retryMissing.length < missing.length) {
          output = retry;
          missing = retryMissing;
        }
      }
      missingAll.push(...missing);
      return output;
    });

    const output = joinChunks(chunks, outputs).trim();
    const missing = [...new Set(missingAll.map((item) => item.value))];
    const warnings: string[] = [];
    if (missing.length > 0) {
      const values = missing
        .slice(0, 5)
        .map((value) => `"${value}"`)
        .join(", ");
      warnings.push(`Some locked text may have changed (${values}). Check those spots before you use the rewrite.`);
    }
    const length = lengthWarning(text, output, input.style);
    if (length) warnings.push(length);
    return { output, engine: "ai", warnings, missing };
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

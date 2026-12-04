import "server-only";

/**
 * Reads provider settings from environment variables at request time.
 * See .env.example for the full list.
 */

export const DEFAULT_OPENAI_MODEL = "gpt-6.1-terra";
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5";
export const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";
export const DEFAULT_ANTHROPIC_VERSION = "2026-10-21";
/** Rewriting needs little reasoning; low effort keeps latency down on the default models. */
const DEFAULT_EFFORT = "low";

export interface OpenAIConfig {
  kind: "openai";
  apiKey?: string;
  baseUrl: string;
  model: string;
  reasoningEffort?: string;
}

export interface AnthropicConfig {
  kind: "anthropic";
  apiKey: string;
  baseUrl: string;
  model: string;
  effort?: string;
  version: string;
  maxTokens: number;
}

export interface LocalConfig {
  kind: "local";
}

export type ProviderConfig = OpenAIConfig | AnthropicConfig | LocalConfig;

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function positiveInt(name: string, fallback: number): number {
  const raw = env(name);
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

let warned = false;
function warnOnce(message: string) {
  if (warned) return;
  warned = true;
  console.warn(`[humanizer] ${message}`);
}

function openAIConfig(): OpenAIConfig | null {
  const apiKey = env("OPENAI_API_KEY");
  const baseUrl = trimSlash(env("OPENAI_BASE_URL") ?? DEFAULT_OPENAI_BASE_URL);
  // Local OpenAI-compatible servers (Ollama, LM Studio, vLLM) may not need a key.
  if (!apiKey && baseUrl === DEFAULT_OPENAI_BASE_URL) return null;
  const model = env("OPENAI_MODEL") ?? DEFAULT_OPENAI_MODEL;
  const reasoningEffort = env("OPENAI_REASONING_EFFORT") ?? (model === DEFAULT_OPENAI_MODEL ? DEFAULT_EFFORT : undefined);
  return { kind: "openai", apiKey, baseUrl, model, reasoningEffort };
}

function anthropicConfig(): AnthropicConfig | null {
  const apiKey = env("ANTHROPIC_API_KEY");
  if (!apiKey) return null;
  const model = env("ANTHROPIC_MODEL") ?? DEFAULT_ANTHROPIC_MODEL;
  return {
    kind: "anthropic",
    apiKey,
    baseUrl: trimSlash(env("ANTHROPIC_BASE_URL") ?? DEFAULT_ANTHROPIC_BASE_URL),
    model,
    effort: env("ANTHROPIC_EFFORT") ?? (model === DEFAULT_ANTHROPIC_MODEL ? DEFAULT_EFFORT : undefined),
    version: env("ANTHROPIC_VERSION") ?? DEFAULT_ANTHROPIC_VERSION,
    maxTokens: positiveInt("ANTHROPIC_MAX_TOKENS", 16_000),
  };
}

export function getProviderConfig(): ProviderConfig {
  const requested = env("AI_PROVIDER")?.toLowerCase();
  switch (requested) {
    case "local":
      return { kind: "local" };
    case "openai": {
      const config = openAIConfig();
      if (config) return config;
      warnOnce("AI_PROVIDER=openai but OPENAI_API_KEY is not set. Using the built-in rule-based engine.");
      return { kind: "local" };
    }
    case "anthropic": {
      const config = anthropicConfig();
      if (config) return config;
      warnOnce("AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is not set. Using the built-in rule-based engine.");
      return { kind: "local" };
    }
    case undefined:
      return openAIConfig() ?? anthropicConfig() ?? { kind: "local" };
    default:
      warnOnce(`Unknown AI_PROVIDER "${requested}". Expected openai, anthropic, or local.`);
      return openAIConfig() ?? anthropicConfig() ?? { kind: "local" };
  }
}

export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

export function getRateLimitConfig(): RateLimitConfig {
  return {
    maxRequests: positiveInt("RATE_LIMIT_MAX_REQUESTS", 40),
    windowMs: positiveInt("RATE_LIMIT_WINDOW_SECONDS", 600) * 1000,
  };
}

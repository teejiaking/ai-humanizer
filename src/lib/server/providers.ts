import "server-only";

import type { AnthropicConfig, OpenAIConfig } from "./config";

/** Minimal clients for the OpenAI Chat Completions and Anthropic Messages APIs. */

export type ProviderErrorCode = "auth" | "not_found" | "bad_request" | "rate_limited" | "unavailable" | "timeout" | "refused" | "truncated" | "empty";

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface CompletionRequest {
  system: string;
  user: string;
  signal: AbortSignal;
  /** Absolute time (ms since epoch) by which the call must finish. */
  deadline: number;
}

const MIN_CALL_MS = 3_000;

function remaining(deadline: number): number {
  return deadline - Date.now();
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body) {
      const error = (body as { error: unknown }).error;
      if (typeof error === "string") return error;
      if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
    }
  } catch {
    // Not JSON.
  }
  return response.statusText || `HTTP ${response.status}`;
}

function parseRetryAfter(response: Response): number | undefined {
  const header = response.headers.get("retry-after");
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function errorForStatus(status: number, detail: string, retryAfterMs?: number): ProviderError {
  if (status === 401 || status === 403) return new ProviderError("auth", detail, status);
  if (status === 404) return new ProviderError("not_found", detail, status);
  if (status === 408) return new ProviderError("timeout", detail, status);
  if (status === 429) return new ProviderError("rate_limited", detail, status, retryAfterMs);
  if (status >= 500) return new ProviderError("unavailable", detail, status, retryAfterMs);
  return new ProviderError("bad_request", detail, status);
}

/** True when a 400 error is about a parameter we can safely drop (reasoning or effort settings). */
function isUnsupportedParameter(error: ProviderError, parameter: RegExp): boolean {
  return error.code === "bad_request" && parameter.test(error.message);
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, request: CompletionRequest): Promise<unknown> {
  const timeLeft = remaining(request.deadline);
  if (timeLeft < MIN_CALL_MS) throw new ProviderError("timeout", "Not enough time left for another model call.");

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(timeLeft)]);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (request.signal.aborted) throw error;
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ProviderError("timeout", "The AI provider did not respond in time.");
    }
    throw new ProviderError("unavailable", error instanceof Error ? error.message : "Network error");
  }

  if (!response.ok) {
    throw errorForStatus(response.status, await readErrorMessage(response), parseRetryAfter(response));
  }
  try {
    return await response.json();
  } catch {
    throw new ProviderError("unavailable", "The AI provider returned an invalid response.");
  }
}

/** Retries once on rate limits and server errors when there is time left. */
async function withRetry<T>(request: CompletionRequest, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof ProviderError) || (error.code !== "rate_limited" && error.code !== "unavailable")) throw error;
    const wait = Math.min(error.retryAfterMs ?? 1_000, 5_000);
    if (remaining(request.deadline) - wait < 10_000) throw error;
    await new Promise((resolve) => setTimeout(resolve, wait));
    if (request.signal.aborted) throw error;
    return call();
  }
}

interface OpenAIChatResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: { content?: string | Array<{ type?: string; text?: string }> | null; refusal?: string | null };
  }>;
}

async function completeOpenAI(config: OpenAIConfig, request: CompletionRequest): Promise<string> {
  const headers: Record<string, string> = {};
  if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
  const url = `${config.baseUrl}/chat/completions`;

  const send = (includeReasoning: boolean) =>
    withRetry(request, () =>
      postJson(
        url,
        headers,
        {
          model: config.model,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.user },
          ],
          ...(includeReasoning && config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
        },
        request,
      ),
    );

  let data: OpenAIChatResponse;
  try {
    data = (await send(true)) as OpenAIChatResponse;
  } catch (error) {
    if (config.reasoningEffort && error instanceof ProviderError && isUnsupportedParameter(error, /reasoning/i)) {
      data = (await send(false)) as OpenAIChatResponse;
    } else {
      throw error;
    }
  }

  const choice = data.choices?.[0];
  if (choice?.message?.refusal) throw new ProviderError("refused", choice.message.refusal);
  const content = choice?.message?.content;
  const text = Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : (content ?? "");
  if (choice?.finish_reason === "length") throw new ProviderError("truncated", "The rewrite was cut off.");
  if (choice?.finish_reason === "content_filter") throw new ProviderError("refused", "The provider's content filter blocked the rewrite.");
  if (!text.trim()) throw new ProviderError("empty", "The AI provider returned an empty rewrite.");
  return text;
}

interface AnthropicResponse {
  stop_reason?: string | null;
  content?: Array<{ type?: string; text?: string }>;
}

async function completeAnthropic(config: AnthropicConfig, request: CompletionRequest): Promise<string> {
  const url = `${config.baseUrl}/v1/messages`;
  const headers = { "x-api-key": config.apiKey, "anthropic-version": config.version };

  const send = (includeEffort: boolean) =>
    withRetry(request, () =>
      postJson(
        url,
        headers,
        {
          model: config.model,
          max_tokens: config.maxTokens,
          system: request.system,
          messages: [{ role: "user", content: request.user }],
          ...(includeEffort && config.effort ? { output_config: { effort: config.effort } } : {}),
        },
        request,
      ),
    );

  let data: AnthropicResponse;
  try {
    data = (await send(true)) as AnthropicResponse;
  } catch (error) {
    if (config.effort && error instanceof ProviderError && isUnsupportedParameter(error, /effort|output_config/i)) {
      data = (await send(false)) as AnthropicResponse;
    } else {
      throw error;
    }
  }

  const text = (data.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
  if (data.stop_reason === "refusal") throw new ProviderError("refused", "The model declined to rewrite this text.");
  if (data.stop_reason === "max_tokens") throw new ProviderError("truncated", "The rewrite was cut off.");
  if (!text.trim()) throw new ProviderError("empty", "The AI provider returned an empty rewrite.");
  return text;
}

export function complete(config: OpenAIConfig | AnthropicConfig, request: CompletionRequest): Promise<string> {
  return config.kind === "openai" ? completeOpenAI(config, request) : completeAnthropic(config, request);
}

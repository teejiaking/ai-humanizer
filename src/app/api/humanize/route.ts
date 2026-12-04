import { z } from "zod";

import {
  AUTOPILOT_MAX_PASSES,
  MAX_DRAFT_WORDS,
  MAX_INPUT_WORDS,
  MAX_KEYWORD_LENGTH,
  MAX_KEYWORDS,
  MAX_TEXT_CHARS,
  MIN_INPUT_WORDS,
  STRENGTH_IDS,
  STYLE_IDS,
} from "@/lib/options";
import { getRateLimitConfig } from "@/lib/server/config";
import { humanize } from "@/lib/server/humanize";
import { ProviderError, type ProviderErrorCode } from "@/lib/server/providers";
import { checkRateLimit, clientKey } from "@/lib/server/rate-limit";
import { countWords, formatCount } from "@/lib/text";

export const maxDuration = 60;

const MAX_BODY_BYTES = 256 * 1024;

const RequestSchema = z.object({
  text: z.string().max(MAX_TEXT_CHARS),
  style: z.enum(STYLE_IDS),
  strength: z.enum(STRENGTH_IDS),
  keywords: z.array(z.string().max(MAX_KEYWORD_LENGTH)).max(MAX_KEYWORDS).default([]),
  lockCitations: z.boolean().default(false),
  pass: z.number().int().min(1).max(AUTOPILOT_MAX_PASSES).default(1),
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .optional(),
});

export type ApiErrorCode =
  | "invalid_request"
  | "too_short"
  | "too_long"
  | "forbidden"
  | "rate_limited"
  | "provider_error"
  | "unavailable"
  | "timeout"
  | "refused"
  | "server_error";

function errorResponse(status: number, code: ApiErrorCode, message: string, headers?: Record<string, string>) {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

const PROVIDER_ERRORS: Record<ProviderErrorCode, { status: number; code: ApiErrorCode; message: string }> = {
  auth: {
    status: 502,
    code: "provider_error",
    message: "The AI service rejected this site's credentials. If you run this site, check the API key.",
  },
  not_found: {
    status: 502,
    code: "provider_error",
    message: "The configured AI model wasn't found. If you run this site, check the model name.",
  },
  bad_request: { status: 502, code: "provider_error", message: "The AI service rejected the request. Please try again." },
  rate_limited: { status: 503, code: "unavailable", message: "The AI service is busy right now. Please try again in a minute." },
  unavailable: { status: 503, code: "unavailable", message: "The AI service is temporarily unavailable. Please try again." },
  timeout: { status: 504, code: "timeout", message: "The AI service took too long to respond. Try again or use a shorter text." },
  refused: { status: 422, code: "refused", message: "The AI model declined to rewrite this text." },
  truncated: { status: 502, code: "provider_error", message: "The rewrite was cut off. Try a shorter text." },
  empty: { status: 502, code: "provider_error", message: "The AI service returned an empty result. Please try again." },
};

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients; rate limiting still applies.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return errorResponse(403, "forbidden", "Cross-origin requests are not allowed.");
  }

  const { maxRequests, windowMs } = getRateLimitConfig();
  const limit = checkRateLimit(clientKey(request), maxRequests, windowMs);
  if (!limit.allowed) {
    return errorResponse(
      429,
      "rate_limited",
      `You've reached the request limit. Try again in ${limit.retryAfterSeconds} seconds.`,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return errorResponse(415, "invalid_request", "Send the request as JSON.");
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return errorResponse(413, "too_long", "The request is too large.");
  }

  let payload: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return errorResponse(413, "too_long", "The request is too large.");
    payload = JSON.parse(raw);
  } catch {
    return errorResponse(400, "invalid_request", "The request body isn't valid JSON.");
  }

  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) {
    return errorResponse(400, "invalid_request", "The request has missing or invalid fields.");
  }
  const body = parsed.data;

  const words = countWords(body.text);
  if (words < MIN_INPUT_WORDS) {
    return errorResponse(400, "too_short", `Enter at least ${MIN_INPUT_WORDS} words to humanize.`);
  }
  const maxWords = body.pass > 1 ? MAX_DRAFT_WORDS : MAX_INPUT_WORDS;
  if (words > maxWords) {
    return errorResponse(413, "too_long", `Text is limited to ${formatCount(maxWords)} words per request.`);
  }

  try {
    const result = await humanize(
      { ...body, seed: body.seed ?? Math.floor(Math.random() * 2 ** 31) },
      request.signal,
    );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (request.signal.aborted) {
      // The client went away; nobody will read this response.
      return errorResponse(499, "server_error", "The request was cancelled.");
    }
    if (error instanceof ProviderError) {
      // Log the provider's status and message, never the user's text.
      console.error(`[humanizer] provider error ${error.code}${error.status ? ` (HTTP ${error.status})` : ""}: ${error.message}`);
      const mapped = PROVIDER_ERRORS[error.code];
      return errorResponse(mapped.status, mapped.code, mapped.message);
    }
    console.error("[humanizer] unexpected error", error);
    return errorResponse(500, "server_error", "Something went wrong. Please try again.");
  }
}

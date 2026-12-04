import type { StrengthId, StyleId } from "./options";

export interface HumanizeRequestBody {
  text: string;
  style: StyleId;
  strength: StrengthId;
  keywords: string[];
  lockCitations: boolean;
  pass: number;
  seed: number;
}

export interface HumanizeResponse {
  output: string;
  engine: "ai" | "local";
  warnings: string[];
  /** Locked keywords or citations that didn't survive the rewrite. */
  missing: string[];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export class HumanizeRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "HumanizeRequestError";
  }
}

function isHumanizeResponse(value: unknown): value is HumanizeResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.output === "string" &&
    (record.engine === "ai" || record.engine === "local") &&
    isStringArray(record.warnings) &&
    isStringArray(record.missing)
  );
}

export async function requestHumanize(body: HumanizeRequestBody, signal: AbortSignal): Promise<HumanizeResponse> {
  let response: Response;
  try {
    response = await fetch("/api/humanize", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new HumanizeRequestError("Couldn't reach the server. Check your connection and try again.", 0, "network");
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Fall through to the generic error below.
  }

  if (!response.ok) {
    const error = (data as { error?: { message?: unknown; code?: unknown } } | null)?.error;
    const message = typeof error?.message === "string" ? error.message : `The server returned an error (${response.status}).`;
    throw new HumanizeRequestError(message, response.status, typeof error?.code === "string" ? error.code : "http_error");
  }
  if (!isHumanizeResponse(data)) {
    throw new HumanizeRequestError("The server sent an unexpected response. Please try again.", response.status, "bad_response");
  }
  return data;
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

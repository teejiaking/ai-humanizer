import "server-only";

/**
 * In-memory sliding-window rate limiter keyed by client IP. It is per server
 * instance, so on multi-instance or serverless deployments use a shared store
 * (for example Redis) for strict limits.
 */

const MAX_TRACKED_CLIENTS = 10_000;
const hits = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitResult {
  const windowStart = now - windowMs;
  const recent = (hits.get(key) ?? []).filter((time) => time > windowStart);

  if (recent.length >= maxRequests) {
    hits.set(key, recent);
    const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  // Re-insert so the Map's insertion order tracks recency, then evict the stalest clients.
  hits.delete(key);
  hits.set(key, recent);
  while (hits.size > MAX_TRACKED_CLIENTS) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
  return { allowed: true, remaining: maxRequests - recent.length, retryAfterSeconds: 0 };
}

/**
 * Client IP from proxy headers. Vercel and typical nginx setups set X-Real-IP;
 * `next start` fills X-Forwarded-For with the socket address when it's missing.
 * Headers can be spoofed when the app is exposed without a proxy, so treat this
 * limiter as best-effort protection.
 */
export function clientKey(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return realIp || forwarded || "unknown";
}

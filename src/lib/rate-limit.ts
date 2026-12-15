import "server-only";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  provider: "upstash" | "memory";
}

const memoryStore = new Map<string, number[]>();

function checkMemoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const timestamps = (memoryStore.get(key) ?? []).filter((ts) => ts > windowStart);

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    memoryStore.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + windowMs,
      provider: "memory",
    };
  }

  timestamps.push(now);
  memoryStore.set(key, timestamps);

  return {
    allowed: true,
    remaining: Math.max(0, limit - timestamps.length),
    resetAt: now + windowMs,
    provider: "memory",
  };
}

export async function checkRateLimit(
  identifier: string,
  limit = 30,
  windowSeconds = 60,
): Promise<RateLimitResult> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const windowMs = windowSeconds * 1000;

  if (!upstashUrl || !upstashToken) {
    return checkMemoryRateLimit(identifier, limit, windowMs);
  }

  const bucketKey = `drivehub:rl:${identifier}:${Math.floor(Date.now() / windowMs)}`;
  try {
    const response = await fetch(`${upstashUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${upstashToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", bucketKey],
        ["PEXPIRE", bucketKey, String(windowMs)],
      ]),
      cache: "no-store",
    });

    if (!response.ok) {
      return checkMemoryRateLimit(identifier, limit, windowMs);
    }

    const results = (await response.json()) as Array<{ result?: number }>;
    const count = Number(results[0]?.result ?? 1);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: Date.now() + windowMs,
      provider: "upstash",
    };
  } catch {
    return checkMemoryRateLimit(identifier, limit, windowMs);
  }
}

// Token-bucket / fixed-window rate limiter with automatic memory-bounded eviction
interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const MAX_RATE_LIMIT_KEYS = 10_000;
const globalForRateLimit = globalThis as unknown as {
  premikeysRateLimitMap?: Map<string, RateLimitRecord>;
  premikeysRateLimitCleanupAt?: number;
};
const rateLimitMap =
  globalForRateLimit.premikeysRateLimitMap ?? new Map<string, RateLimitRecord>();
if (!globalForRateLimit.premikeysRateLimitMap) {
  globalForRateLimit.premikeysRateLimitMap = rateLimitMap;
}

function pruneExpiredRecords(now: number) {
    const lastCleanupAt = globalForRateLimit.premikeysRateLimitCleanupAt ?? 0;

    // Throttle O(N) expired scan to at most once every 5s (or 60s when under cap)
    if (
      (rateLimitMap.size < MAX_RATE_LIMIT_KEYS && now - lastCleanupAt < 60_000) ||
      now - lastCleanupAt < 5_000
    ) {
      // Still keep bounded size in O(1) if under cap pressure between scans
      if (rateLimitMap.size >= MAX_RATE_LIMIT_KEYS) {
        let evicted = 0;
        for (const k of rateLimitMap.keys()) {
          rateLimitMap.delete(k);
          evicted++;
          if (evicted >= 50) break;
        }
      }
      return;
    }

    globalForRateLimit.premikeysRateLimitCleanupAt = now;
    for (const [k, rec] of rateLimitMap.entries()) {
      if (rec.resetAt <= now) {
        rateLimitMap.delete(k);
      }
    }

    // Hard cap protection against spoofed IP floods
    if (rateLimitMap.size >= MAX_RATE_LIMIT_KEYS) {
      let evicted = 0;
      for (const k of rateLimitMap.keys()) {
        rateLimitMap.delete(k);
        evicted++;
        if (evicted >= 50) break;
      }
    }
  }

  export function checkRateLimit(
    key: string,
    maxAttempts = 5,
    windowMs = 60 * 1000
  ): { allowed: boolean; remaining: number; retryAfterSec?: number; limit: number } {
    const now = Date.now();
    pruneExpiredRecords(now);

    const record = rateLimitMap.get(key);

    if (!record || record.resetAt <= now) {
      rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, maxAttempts - 1), limit: maxAttempts };
    }

    if (record.count >= maxAttempts) {
      const retryAfterSec = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec, limit: maxAttempts };
    }

    record.count += 1;
    return { allowed: true, remaining: Math.max(0, maxAttempts - record.count), limit: maxAttempts };
  }

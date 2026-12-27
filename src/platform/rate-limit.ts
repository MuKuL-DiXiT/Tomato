import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from './errors.js';
import type { Metrics } from './metrics.js';
import type { Redis } from './redis.js';

export interface RateLimit {
  /** Requests allowed per minute, per actor (or IP when anonymous) and route. */
  perMinute: number;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    rateLimit?: RateLimit | false;
  }
}

const WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 600;

// Fixed window. INCR and PEXPIRE run together so a crash cannot leave a key without a TTL.
const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}`;

export function createRateLimiter(
  redis: Redis | null,
  metrics: Metrics,
  options: { enabled: boolean; multiplier: number },
) {
  const memory = new Map<string, { count: number; resetAt: number }>();

  return async function rateLimit(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rule = req.routeOptions.config.rateLimit;
    const route = req.routeOptions.url;
    if (!options.enabled || rule === false || !route?.startsWith('/api')) return;
    const limit = Math.max(1, Math.floor((rule?.perMinute ?? DEFAULT_LIMIT) * options.multiplier));
    const who = req.actor ? `u:${req.actor.id}` : `ip:${req.ip}`;
    const key = `rl:${req.method}:${route}:${who}`;

    let count: number;
    let ttl: number;
    if (!redis) {
      const now = Date.now();
      const entry = memory.get(key);
      if (!entry || entry.resetAt <= now) {
        memory.set(key, { count: 1, resetAt: now + WINDOW_MS });
        count = 1;
        ttl = WINDOW_MS;
      } else {
        entry.count += 1;
        count = entry.count;
        ttl = Math.max(1, entry.resetAt - now);
      }
    } else {
      try {
        [count, ttl] = (await redis.eval(SCRIPT, 1, key, WINDOW_MS)) as [number, number];
      } catch (err) {
        // Losing the limiter must not take the API down with it.
        req.log.warn({ err }, 'rate limiter unavailable, allowing request');
        return;
      }
    }

    void reply.header('x-ratelimit-limit', limit);
    void reply.header('x-ratelimit-remaining', Math.max(0, limit - count));
    if (count > limit) {
      metrics.rateLimited.inc({ route });
      const retryAfter = Math.max(1, Math.ceil(ttl / 1000));
      void reply.header('retry-after', retryAfter);
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests, slow down', {
        retry_after_seconds: retryAfter,
      });
    }
  };
}

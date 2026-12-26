import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEAR, startHarness, type ErrorJson, type Harness } from '../helpers/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.stop());

describe('rate limiting', () => {
  it('limits per caller with a standard error and Retry-After', async () => {
    const login = () =>
      h.call<ErrorJson>('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'x' } });
    const results = [];
    for (let i = 0; i < 31; i++) results.push(await login());
    expect(results.slice(0, 30).every((r) => r.status === 401)).toBe(true);
    const limited = results[30]!;
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('never throttles 100 riders pinging, even at five times the normal rate', async () => {
    const { riders } = await h.actors({ riders: 100 });
    // One minute of pings at one per second instead of one per five seconds.
    for (let round = 0; round < 60; round++) {
      const replies = await Promise.all(riders.map((r) => h.ping(r, NEAR)));
      expect(replies.every((r) => r.status === 200)).toBe(true);
    }
  });

  it('never throttles 300 orders from a single customer', async () => {
    const { customers, restaurants } = await h.actors({ customers: 1, restaurants: 1 });
    const statuses: number[] = [];
    // In waves of 50: macOS refuses more than 128 connections that arrive at the same instant.
    for (let wave = 0; wave < 6; wave++) {
      const replies = await Promise.all(
        Array.from({ length: 50 }, () =>
          h.call('POST', '/api/orders', {
            token: customers[0]!.token,
            headers: { 'idempotency-key': randomUUID() },
            body: { restaurant_id: restaurants[0]!.id },
          }),
        ),
      );
      statuses.push(...replies.map((r) => r.status));
    }
    expect(statuses).toHaveLength(300);
    expect(new Set(statuses)).toEqual(new Set([201]));
  });

  it('keeps serving when the limiter cannot reach Redis', async () => {
    const original = h.c.redis.eval.bind(h.c.redis);
    h.c.redis.eval = () => Promise.reject(new Error('redis down'));
    try {
      const { customers } = await h.actors({ customers: 1 });
      expect((await h.call('GET', '/api/auth/me', { token: customers[0]!.token })).status).toBe(
        200,
      );
    } finally {
      h.c.redis.eval = original;
    }
  });
});

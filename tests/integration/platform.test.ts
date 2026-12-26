import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../../src/db/seed.js';
import { users } from '../../src/modules/auth/auth.tables.js';
import {
  menuItems,
  orderEvents,
  orders,
  restaurants,
} from '../../src/modules/orders/orders.tables.js';
import { dispatchState, offers } from '../../src/modules/dispatch/dispatch.tables.js';
import { paymentEvents } from '../../src/modules/payments/payments.tables.js';
import { riders } from '../../src/modules/riders/riders.tables.js';
import { startHarness, type ErrorJson, type Harness } from '../helpers/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
  await seed(h.c, h.config);
});
afterAll(() => h.stop());

const expectError = (body: unknown, code: string) =>
  expect(body).toEqual({
    error: {
      code,
      message: expect.any(String) as string,
      details: expect.toSatisfy(() => true) as unknown,
      request_id: expect.any(String) as string,
    },
  });

describe('operations', () => {
  it('reports health, readiness and metrics', async () => {
    expect((await h.call('GET', '/health')).body).toEqual({ status: 'ok' });
    expect((await h.call('GET', '/ready')).body).toEqual({
      status: 'ok',
      postgres: 'ok',
      redis: 'ok',
    });
    const metrics = await h.call<string>('GET', '/metrics');
    expect(metrics.body).toContain('http_request_duration_seconds');
  });

  it('serves OpenAPI docs that cover the contract', async () => {
    expect((await h.call('GET', '/docs')).status).toBe(200);
    const spec = await h.call<{ paths: Record<string, Record<string, unknown>> }>(
      'GET',
      '/docs/json',
    );
    const listed = Object.entries(spec.body.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((m) => `${m.toUpperCase()} ${path}`),
    );
    expect(listed).toEqual(
      expect.arrayContaining([
        'POST /api/orders',
        'POST /api/orders/{id}/status',
        'GET /api/orders/{id}',
        'GET /api/orders/{id}/track',
        'POST /api/eval/actors',
        'POST /api/riders/{id}/location',
        'GET /api/riders/{id}/offers',
        'POST /api/riders/{id}/offers/{offerId}/accept',
        'POST /api/payments/webhook',
        'POST /api/support/ask',
      ]),
    );
  });
});

describe('error shape', () => {
  it('is the same for unknown routes, bad JSON, bad URLs, bad types and validation', async () => {
    const { customers } = await h.actors({ customers: 1 });
    const token = customers[0]!.token;
    const cases: [string, number, Promise<{ status: number; body: unknown }>][] = [
      ['NOT_FOUND', 404, h.call('GET', '/api/nope')],
      ['INVALID_JSON', 400, h.call('POST', '/api/auth/login', { body: '{oops' })],
      ['BAD_URL', 400, h.call('GET', '/%zz')],
      [
        'INVALID_MEDIA_TYPE',
        415,
        h.call('POST', '/api/auth/login', { body: 'x', headers: { 'content-type': 'text/csv' } }),
      ],
      ['VALIDATION_ERROR', 400, h.call('POST', '/api/auth/login', { body: {} })],
      ['VALIDATION_ERROR', 400, h.call('GET', '/api/orders/not-a-uuid', { token })],
      ['UNAUTHORIZED', 401, h.call('GET', '/api/auth/me')],
      ['INVALID_TOKEN', 401, h.call('GET', '/api/auth/me', { token: 'junk' })],
    ];
    for (const [code, status, pending] of cases) {
      const res = await pending;
      expect(res.status, code).toBe(status);
      expectError(res.body, code);
    }
  });

  it('echoes a sane request id and replaces a hostile one', async () => {
    const ok = await h.call<ErrorJson>('GET', '/api/nope', {
      headers: { 'x-request-id': 'abc-1' },
    });
    expect(ok.body.error.request_id).toBe('abc-1');
    expect(ok.headers.get('x-request-id')).toBe('abc-1');
    const bad = await h.call<ErrorJson>('GET', '/api/nope', {
      headers: { 'x-request-id': 'a b<script>' },
    });
    expect(bad.body.error.request_id).not.toContain('script');
  });
});

describe('auth', () => {
  it('registers, logs in and never returns or stores the password', async () => {
    const account = { name: 'Asha', email: 'Asha@Example.com', password: 'long-enough-1' };
    const created = await h.call('POST', '/api/auth/register', { body: account });
    expect(created.status).toBe(201);
    expect(JSON.stringify(created.body)).not.toContain('long-enough-1');
    expect((await h.call('POST', '/api/auth/register', { body: account })).status).toBe(409);

    const login = await h.call<{ token: string }>('POST', '/api/auth/login', { body: account });
    expect(login.status).toBe(200);
    const me = await h.call('GET', '/api/auth/me', { token: login.body.token });
    expect(me.body).toMatchObject({ role: 'customer', email: 'asha@example.com' });

    const [row] = await h.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE email = 'asha@example.com'`,
    );
    expect(row!.password_hash).toMatch(/^scrypt\$/);
  });

  it('answers the same for a wrong password and an unknown email', async () => {
    const bodies = [
      { email: 'admin@test.dev', password: 'wrong' },
      { email: 'nobody@test.dev', password: 'wrong' },
    ];
    for (const body of bodies) {
      const res = await h.call('POST', '/api/auth/login', { body });
      expect(res.status).toBe(401);
      expectError(res.body, 'INVALID_CREDENTIALS');
    }
  });

  it('seeds the admin once', async () => {
    await seed(h.c, h.config);
    const login = await h.call('POST', '/api/auth/login', {
      body: { email: 'admin@test.dev', password: 'admin-password-1' },
    });
    expect(login.body).toMatchObject({ user: { role: 'admin' } });
  });
});

describe('eval hooks', () => {
  it('returns actors with working tokens', async () => {
    const res = await h.actors({ riders: 2, restaurants: 1, customers: 1, rider_capacity: 3 });
    expect(res.riders).toHaveLength(2);
    expect(res.riders[0]).toEqual({
      id: expect.any(String) as string,
      token: expect.any(String) as string,
      capacity: 3,
    });
    const rider = res.riders[0]!;
    const own = await h.call('GET', `/api/riders/${rider.id}`, { token: rider.token });
    expect(own.body).toEqual({ id: rider.id, capacity: 3, load: 0 });
    const other = await h.call('GET', `/api/riders/${res.riders[1]!.id}`, { token: rider.token });
    expect(other.status).toBe(403);
  });
});

it('table definitions match the migrated database', async () => {
  const tables: PgTable[] = [
    users,
    riders,
    restaurants,
    menuItems,
    orders,
    orderEvents,
    paymentEvents,
    offers,
    dispatchState,
  ];
  for (const table of tables) {
    const { name, columns } = getTableConfig(table);
    const rows = await h.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1`,
      [name],
    );
    const inDb = rows.map((r) => `${r.column_name}:${r.is_nullable === 'NO'}`).sort();
    // created_at-like columns that a module never reads may exist only in the database.
    for (const col of columns) expect(inDb, name).toContain(`${col.name}:${col.notNull}`);
  }
});

describe('with eval hooks off', () => {
  it('does not register the route', async () => {
    const off = await startHarness({ EVAL_HOOKS_ENABLED: 'false' });
    try {
      const res = await off.call('POST', '/api/eval/actors', { body: { riders: 1 } });
      expect(res.status).toBe(404);
    } finally {
      await off.stop();
    }
  });
});

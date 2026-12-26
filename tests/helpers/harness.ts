import { randomUUID } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { inject } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createContainer, type Container } from '../../src/container.js';
import { migrate } from '../../src/db/migrate.js';
import { sign } from '../../src/modules/payments/index.js';

export const NEAR = { lat: 12.9716, lng: 77.5946 };
export const WEBHOOK_SECRET = 'whsec_test_secret';

export interface Res<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}
export interface TestActor {
  id: string;
  token: string;
}
export interface OrderJson {
  id: string;
  status: string;
  total: number;
  payment_status: string;
  rider_id: string | null;
  [key: string]: unknown;
}
export interface ErrorJson {
  error: { code: string; message: string; details: unknown; request_id: string };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** Polls until `probe` returns something truthy. Use this instead of sleeping. */
export async function waitFor<T>(
  probe: () => Promise<T | undefined | null | false> | T | undefined | null | false,
  what = 'condition',
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

export type Harness = Awaited<ReturnType<typeof startHarness>>;

/**
 * A real server on a real port over an empty database and Redis. Queue workers are off unless
 * PROCESS_ROLE=all is passed, so race tests decide for themselves when dispatch runs.
 */
export async function startHarness(
  env: Record<string, string> = {},
  overrides: Parameters<typeof createContainer>[2] = {},
) {
  const port = await freePort();
  const config = loadConfig({
    PROCESS_ROLE: 'api',
    HOST: '127.0.0.1',
    PORT: String(port),
    LOG_LEVEL: process.env['TEST_LOG_LEVEL'] ?? 'silent',
    DATABASE_URL: inject('databaseUrl'),
    REDIS_URL: inject('redisUrl'),
    EVAL_HOOKS_ENABLED: 'true',
    PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ADMIN_EMAIL: 'admin@test.dev',
    ADMIN_PASSWORD: 'admin-password-1',
    ...env,
  });
  const c: Container = createContainer(config, undefined, overrides);
  await c.database.pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.redis.flushall();
  await migrate(c.database.pool, c.logger);
  const app = await buildApp(c);
  await app.listen({ host: config.HOST, port });
  const stopWorker = config.PROCESS_ROLE === 'api' ? null : await c.dispatch.startWorker();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function call<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string | undefined; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<Res<T>> {
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...options.headers,
      },
      ...(options.body !== undefined
        ? { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }
        : {}),
    });
    const text = await res.text();
    let body: unknown = text;
    if (res.headers.get('content-type')?.includes('json')) body = JSON.parse(text);
    return { status: res.status, body: body as T, headers: res.headers };
  }

  async function actors(counts: {
    riders?: number;
    restaurants?: number;
    customers?: number;
    rider_capacity?: number;
  }) {
    const res = await call<{
      riders: (TestActor & { capacity: number })[];
      restaurants: TestActor[];
      customers: TestActor[];
    }>('POST', '/api/eval/actors', { body: { near: NEAR, ...counts } });
    if (res.status !== 200) throw new Error(`actors failed: ${JSON.stringify(res.body)}`);
    return res.body;
  }

  function webhook(event: unknown, options: { secret?: string; at?: number } = {}) {
    const raw = JSON.stringify(event);
    const at = options.at ?? Math.floor(Date.now() / 1000);
    return call<{ received: boolean; duplicate: boolean; applied: boolean } & Partial<ErrorJson>>(
      'POST',
      '/api/payments/webhook',
      {
        body: raw,
        headers: { 'x-signature': sign(options.secret ?? WEBHOOK_SECRET, at, Buffer.from(raw)) },
      },
    );
  }

  const paymentEvent = (order: { id: string; total: number }, id: string = randomUUID()) => ({
    id,
    type: 'payment.succeeded',
    data: { order_id: order.id, amount: order.total },
  });

  async function placeOrder(
    customer: TestActor,
    restaurant: TestActor,
    body: Record<string, unknown> = {},
  ): Promise<OrderJson> {
    const res = await call<OrderJson>('POST', '/api/orders', {
      token: customer.token,
      headers: { 'idempotency-key': randomUUID() },
      body: {
        restaurant_id: restaurant.id,
        items: [{ name: 'Veg Biryani', quantity: 1 }],
        ...body,
      },
    });
    if (res.status !== 201) throw new Error(`order failed: ${JSON.stringify(res.body)}`);
    return res.body;
  }

  const setStatus = (actor: { token: string }, orderId: string, status: string) =>
    call<OrderJson & Partial<ErrorJson>>('POST', `/api/orders/${orderId}/status`, {
      token: actor.token,
      body: { status },
    });

  async function mustSetStatus(actor: { token: string }, orderId: string, status: string) {
    const res = await setStatus(actor, orderId, status);
    if (res.status !== 200) throw new Error(`${status} failed: ${JSON.stringify(res.body)}`);
    return res.body;
  }

  /** Places, pays, accepts and readies an order through the public API. */
  async function readyOrder(
    customer: TestActor,
    restaurant: TestActor,
    body: Record<string, unknown> = {},
  ): Promise<OrderJson> {
    const order = await placeOrder(customer, restaurant, body);
    const paid = await webhook(paymentEvent(order));
    if (paid.status !== 200) throw new Error(`payment failed: ${JSON.stringify(paid.body)}`);
    await mustSetStatus(restaurant, order.id, 'ACCEPTED');
    return mustSetStatus(restaurant, order.id, 'READY');
  }

  const ping = (rider: TestActor, at: { lat: number; lng: number } = NEAR) =>
    call('POST', `/api/riders/${rider.id}/location`, { token: rider.token, body: at });

  const offersOf = async (rider: TestActor) =>
    (
      await call<{ offers: { offer_id: string; order_id: string }[] }>(
        'GET',
        `/api/riders/${rider.id}/offers`,
        { token: rider.token },
      )
    ).body.offers;

  const accept = (rider: TestActor, offerId: string) =>
    call<{ order_id: string } & Partial<ErrorJson>>(
      'POST',
      `/api/riders/${rider.id}/offers/${offerId}/accept`,
      { token: rider.token },
    );

  const reject = (rider: TestActor, offerId: string) =>
    call<Partial<ErrorJson>>('POST', `/api/riders/${rider.id}/offers/${offerId}/reject`, {
      token: rider.token,
    });

  /**
   * Recomputes every rider's load from the orders and offers behind it. Call it at the end of a
   * test: it catches a slot that was released twice or never.
   */
  async function expectBooksBalanced(): Promise<void> {
    const wrong = await query(`
      SELECT r.id, r.load, r.capacity, x.actual FROM riders r CROSS JOIN LATERAL (
        SELECT (SELECT count(*) FROM orders o WHERE o.rider_id = r.id AND o.status IN ('READY', 'PICKED_UP'))
             + (SELECT count(*) FROM offers f WHERE f.rider_id = r.id AND f.status = 'PENDING') AS actual
      ) x WHERE r.load <> x.actual OR x.actual > r.capacity`);
    if (wrong.length > 0) throw new Error(`Rider load is off: ${JSON.stringify(wrong)}`);
  }

  const getOrder = async (id: string) => {
    const admin = await adminToken();
    return (await call<OrderJson>('GET', `/api/orders/${id}`, { token: admin })).body;
  };

  let adminTokenPromise: Promise<string> | undefined;
  const adminToken = () =>
    (adminTokenPromise ??= c.auth.issueToken({ id: randomUUID(), role: 'admin' }));

  const query = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
    (await c.database.pool.query(sql, params)).rows as T[];

  return {
    c,
    config,
    baseUrl,
    call,
    actors,
    webhook,
    paymentEvent,
    placeOrder,
    readyOrder,
    setStatus,
    mustSetStatus,
    getOrder,
    ping,
    offersOf,
    accept,
    reject,
    expectBooksBalanced,
    adminToken,
    query,
    async stop() {
      await app.close();
      await stopWorker?.();
      await c.close();
    },
  };
}

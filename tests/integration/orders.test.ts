import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startHarness,
  type ErrorJson,
  type Harness,
  type OrderJson,
  type TestActor,
} from '../helpers/harness.js';

let h: Harness;
let customer: TestActor;
let stranger: TestActor;
let restaurant: TestActor;
let otherRestaurant: TestActor;
let rider: TestActor;
let admin: { token: string };

beforeAll(async () => {
  h = await startHarness();
  const a = await h.actors({ riders: 1, restaurants: 2, customers: 2 });
  [customer, stranger] = a.customers as [TestActor, TestActor];
  [restaurant, otherRestaurant] = a.restaurants as [TestActor, TestActor];
  rider = a.riders[0]!;
  admin = { token: await h.adminToken() };
});
afterAll(() => h.stop());

const create = (key: string, body: unknown, token = customer.token) =>
  h.call<OrderJson & ErrorJson>('POST', '/api/orders', {
    token,
    body,
    headers: { 'idempotency-key': key },
  });

/** Puts an order into any status without going through the API, to test transitions out of it. */
async function orderIn(status: string): Promise<OrderJson> {
  const order = await h.placeOrder(customer, restaurant);
  await h.query(
    `UPDATE orders SET status = $2::text, payment_status = 'PAID',
       rider_id = CASE WHEN $2::text IN ('READY','PICKED_UP','DELIVERED') THEN $3::uuid END
     WHERE id = $1`,
    [order.id, status, rider.id],
  );
  // An assigned order counts towards load; keep the books straight for the release on delivery.
  await h.query(
    `UPDATE riders SET load = (SELECT count(*) FROM orders
       WHERE rider_id = $1 AND status IN ('READY','PICKED_UP')) WHERE id = $1`,
    [rider.id],
  );
  return order;
}

beforeAll(async () => {
  await h.query('UPDATE riders SET capacity = 20 WHERE id = $1', [rider.id]);
});

describe('creating an order', () => {
  it('returns id, status and an integer total priced from the menu', async () => {
    const res = await create(randomUUID(), {
      restaurant_id: restaurant.id,
      items: [{ name: 'Veg Biryani', quantity: 2, price: 1 }],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'PLACED', total: 43_800, payment_status: 'UNPAID' });
    const read = await h.call('GET', `/api/orders/${res.body.id}`, { token: customer.token });
    expect(read.body).toEqual(res.body);
  });

  it('accepts a body with only a restaurant and one with common aliases', async () => {
    expect((await create(randomUUID(), { restaurant_id: restaurant.id })).status).toBe(201);
    const res = await create(randomUUID(), {
      restaurantId: restaurant.id,
      items: [{ title: 'Thali', qty: 2, unit_price: 150 }],
      dropoff: { latitude: 12.98, longitude: 77.6 },
      something_else: true,
    });
    expect(res.body).toMatchObject({ total: 300, drop: { lat: 12.98, lng: 77.6 } });
  });

  it('rejects bad input, wrong roles and missing keys', async () => {
    const body = { restaurant_id: restaurant.id };
    expect((await create(randomUUID(), {})).status).toBe(400);
    expect((await create(randomUUID(), { ...body, drop: { lat: 91, lng: 0 } })).status).toBe(400);
    expect((await create(randomUUID(), { ...body, items: [{ quantity: 0 }] })).status).toBe(400);
    expect((await create(randomUUID(), { ...body, items: [{ name: 'a\u0000b' }] })).status).toBe(
      400,
    );
    expect((await create(randomUUID(), { restaurant_id: randomUUID() })).status).toBe(404);
    expect((await create(randomUUID(), body, restaurant.token)).status).toBe(403);
    expect((await h.call('POST', '/api/orders', { body })).status).toBe(401);
    expect((await h.call('POST', '/api/orders', { token: customer.token, body })).status).toBe(400);
  });
});

describe('idempotency', () => {
  const body = () => ({ restaurant_id: restaurant.id, items: [{ name: 'Margherita' }] });

  it('creates one order for 25 parallel duplicates and answers all of them the same', async () => {
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 25 }, () => create(key, body())));
    expect(new Set(results.map((r) => r.status))).toEqual(new Set([201]));
    for (const r of results) expect(r.body).toEqual(results[0]!.body);
    const rows = await h.query('SELECT 1 FROM orders WHERE idempotency_key = $1', [key]);
    expect(rows).toHaveLength(1);
    const events = await h.query('SELECT 1 FROM order_events WHERE order_id = $1', [
      results[0]!.body.id,
    ]);
    expect(events).toHaveLength(1);
  });

  it('returns the original response even after the order moved on', async () => {
    const key = randomUUID();
    const first = await create(key, body());
    await h.mustSetStatus(customer, first.body.id, 'CANCELLED');
    const again = await create(key, body());
    expect(again.body).toEqual(first.body);
    expect(again.headers.get('idempotent-replayed')).toBe('true');
  });

  it('answers 422 for the same key with another body, also in parallel', async () => {
    const key = randomUUID();
    await create(key, body());
    const other = await create(key, { ...body(), items: [{ name: 'Veg Biryani' }] });
    expect(other.status).toBe(422);
    expect(other.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const raced = randomUUID();
    const mixed = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        create(raced, { ...body(), drop_address: i % 2 ? 'A' : 'B' }),
      ),
    );
    expect(mixed.map((r) => r.status).sort()).toEqual([
      ...Array<number>(5).fill(201),
      ...Array<number>(5).fill(422),
    ]);
  });

  it('scopes keys to the customer', async () => {
    const key = randomUUID();
    const mine = await create(key, body());
    const theirs = await create(key, body(), stranger.token);
    expect(theirs.status).toBe(201);
    expect(theirs.body.id).not.toBe(mine.body.id);
  });
});

describe('ownership', () => {
  it('hides orders from other parties', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const read = (token: string) => h.call('GET', `/api/orders/${order.id}`, { token });
    expect((await read(customer.token)).status).toBe(200);
    expect((await read(restaurant.token)).status).toBe(200);
    expect((await read(admin.token)).status).toBe(200);
    for (const other of [stranger, otherRestaurant, rider])
      expect((await read(other.token)).status).toBe(403);
    expect((await h.setStatus(stranger, order.id, 'CANCELLED')).status).toBe(403);
    expect((await h.setStatus(otherRestaurant, order.id, 'CANCELLED')).status).toBe(403);
    const missing = await h.call('GET', `/api/orders/${randomUUID()}`, { token: customer.token });
    expect(missing.status).toBe(404);

    const list = await h.call<{ orders: OrderJson[] }>('GET', '/api/orders?limit=200', {
      token: stranger.token,
    });
    expect(list.body.orders.every((o) => o['customer_id'] === stranger.id)).toBe(true);
  });
});

describe('state machine over the API', () => {
  const STATUSES = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] as const;
  const LEGAL: Record<string, string[]> = {
    'PLACED>ACCEPTED': ['restaurant'],
    'PLACED>CANCELLED': ['customer', 'restaurant', 'admin'],
    'ACCEPTED>READY': ['restaurant'],
    'ACCEPTED>CANCELLED': ['restaurant', 'admin'],
    'READY>PICKED_UP': ['rider'],
    'READY>CANCELLED': ['admin'],
    'PICKED_UP>DELIVERED': ['rider'],
  };

  it('answers 409 for every illegal transition and leaves the order alone', async () => {
    const who: Record<string, { token: string }> = { customer, restaurant, rider, admin };
    for (const from of STATUSES) {
      const order = await orderIn(from);
      for (const to of STATUSES) {
        const legalFor = LEGAL[`${from}>${to}`];
        for (const [role, actor] of Object.entries(who)) {
          if (legalFor?.includes(role)) continue;
          const res = await h.setStatus(actor, order.id, to);
          // A pair nobody may do is always 409 for a party to the order.
          const riderIsParty = ['READY', 'PICKED_UP', 'DELIVERED'].includes(from);
          const isParty = role !== 'rider' || riderIsParty;
          const label = `${role} ${from}>${to}`;
          if (!legalFor && isParty) expect(res.status, label).toBe(409);
          else expect([403, 409], label).toContain(res.status);
        }
      }
      expect((await h.getOrder(order.id)).status).toBe(from);
    }
  });

  it('needs payment before ACCEPTED, then walks forward and records events', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const unpaid = await h.setStatus(restaurant, order.id, 'ACCEPTED');
    expect(unpaid.status).toBe(409);
    expect(unpaid.body.error!.code).toBe('ORDER_NOT_PAID');
    await h.webhook(h.paymentEvent(order));
    await h.mustSetStatus(restaurant, order.id, 'accepted');
    await h.mustSetStatus(restaurant, order.id, 'READY');
    const timeline = await h.call<{ events: { type: string; to_status: string | null }[] }>(
      'GET',
      `/api/orders/${order.id}/timeline`,
      { token: customer.token },
    );
    expect(timeline.body.events.map((e) => e.to_status ?? e.type)).toEqual([
      'PLACED',
      'paid',
      'ACCEPTED',
      'READY',
    ]);
  });

  it('lets one of several parallel transitions through', async () => {
    const order = await orderIn('ACCEPTED');
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => h.setStatus(restaurant, order.id, 'READY')),
      ...Array.from({ length: 5 }, () => h.setStatus(restaurant, order.id, 'CANCELLED')),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
  });

  it('marks a paid order REFUND_PENDING on cancel, and an unpaid one not', async () => {
    const paid = await h.placeOrder(customer, restaurant);
    await h.webhook(h.paymentEvent(paid));
    expect((await h.mustSetStatus(customer, paid.id, 'CANCELLED')).payment_status).toBe(
      'REFUND_PENDING',
    );
    const unpaid = await h.placeOrder(customer, restaurant);
    expect((await h.mustSetStatus(customer, unpaid.id, 'CANCELLED')).payment_status).toBe('UNPAID');
  });
});

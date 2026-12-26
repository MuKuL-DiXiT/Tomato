import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offsetKm } from '../../src/platform/geo.js';
import {
  NEAR,
  startHarness,
  waitFor,
  type ErrorJson,
  type Harness,
  type TestActor,
} from '../helpers/harness.js';
import { openStream } from '../helpers/sse.js';

let h: Harness;
let customer: TestActor;
let stranger: TestActor;
let restaurant: TestActor;
let rider: TestActor;
beforeAll(async () => {
  h = await startHarness({ SSE_HEARTBEAT_MS: '100', ETA_MIN_INTERVAL_MS: '0' });
});
beforeEach(async () => {
  await h.c.redis.flushall();
  const a = await h.actors({ riders: 1, restaurants: 1, customers: 2 });
  [customer, stranger] = a.customers as [TestActor, TestActor];
  restaurant = a.restaurants[0]!;
  rider = a.riders[0]!;
});
afterAll(() => h.stop());

const track = (id: string, token = customer.token) =>
  openStream(`${h.baseUrl}/api/orders/${id}/track`, token);
const count = (s: Awaited<ReturnType<typeof track>>, event: string) =>
  s.events.filter((e) => e.event === event).length;

async function assigned() {
  await h.ping(rider);
  const order = await h.readyOrder(customer, restaurant);
  await h.c.dispatch.dispatcher.search(order.id);
  const [offer] = await h.offersOf(rider);
  expect((await h.accept(rider, offer!.offer_id)).status).toBe(200);
  return order;
}

describe('tracking stream', () => {
  it('follows an order from snapshot to delivery, then ends and cleans up', async () => {
    await h.ping(rider);
    const order = await h.readyOrder(customer, restaurant);
    const s = await track(order.id);
    expect(s.res.headers.get('content-type')).toContain('text/event-stream');
    const first = await waitFor(() => s.events[0], 'a snapshot');
    expect(first).toMatchObject({
      event: 'snapshot',
      data: { status: 'READY', order: { id: order.id }, rider_location: null },
    });
    expect(first.data['eta_seconds']).toBeGreaterThan(0);

    await h.c.dispatch.dispatcher.search(order.id);
    const [offer] = await h.offersOf(rider);
    await h.accept(rider, offer!.offer_id);
    const status = await waitFor(() => s.events.find((e) => e.event === 'status'), 'assignment');
    expect(status.data).toMatchObject({ status: 'READY', order: { rider_id: rider.id } });

    const at = offsetKm(NEAR, 0.4, 45);
    await h.ping(rider, at);
    const location = await waitFor(() => s.events.find((e) => e.event === 'location'), 'location');
    expect(location.data).toMatchObject({ rider_id: rider.id, ...at });
    const etas = count(s, 'eta');
    await h.ping(rider, offsetKm(NEAR, 0.3, 45));
    await waitFor(() => count(s, 'eta') > etas, 'a fresh ETA');

    await h.mustSetStatus(rider, order.id, 'PICKED_UP');
    await h.mustSetStatus(rider, order.id, 'DELIVERED');
    await waitFor(() => s.state.ended, 'the stream to end');
    const statuses = s.events.filter((e) => e.event === 'status').map((e) => e.data['status']);
    expect(statuses.at(-1)).toBe('DELIVERED');
    expect(s.events.filter((e) => e.event === 'snapshot')).toHaveLength(1);
    await waitFor(() => h.c.pubsub.channelCount === 0, 'channels to close');
  });

  it('sends the rider position in the snapshot of an assigned order, and heartbeats', async () => {
    const order = await assigned();
    const s = await track(order.id);
    const first = await waitFor(() => s.events[0], 'a snapshot');
    expect(first.data['rider_location']).toMatchObject({ rider_id: rider.id, ...NEAR });
    await waitFor(() => s.state.heartbeats >= 2, 'heartbeats');
    await s.close();
  });

  it('does not leak the rider after delivery and closes at once for finished orders', async () => {
    const order = await assigned();
    await h.mustSetStatus(rider, order.id, 'PICKED_UP');
    await h.mustSetStatus(rider, order.id, 'DELIVERED');
    const s = await track(order.id);
    await waitFor(() => s.state.ended, 'the stream to end');
    expect(s.events).toHaveLength(1);
    expect(s.events[0]!.data).toMatchObject({ status: 'DELIVERED', rider_location: null });
  });

  it('answers with JSON errors before the stream starts', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const read = (token?: string) =>
      h.call<ErrorJson>('GET', `/api/orders/${order.id}/track`, { token });
    expect((await read()).body.error.code).toBe('UNAUTHORIZED');
    expect((await read(stranger.token)).status).toBe(403);
    expect((await read(rider.token)).status).toBe(403);
  });

  it('cleans up subscriptions when 30 viewers disconnect', async () => {
    const order = await assigned();
    const streams = await Promise.all(Array.from({ length: 30 }, () => track(order.id)));
    await waitFor(() => streams.every((s) => s.events.length > 0), 'snapshots');
    expect(h.c.pubsub.channelCount).toBe(2);
    await h.ping(rider);
    await waitFor(() => streams.every((s) => count(s, 'location') === 1), 'fan-out');
    await Promise.all(streams.map((s) => s.close()));
    await waitFor(() => h.c.pubsub.channelCount === 0, 'channels to close');
    const metrics = await h.call<string>('GET', '/metrics');
    expect(metrics.body).toMatch(/^sse_connections 0$/m);
  });
});

describe('admin orders', () => {
  it('lists orders with delay reasons for admins only', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const res = await h.call<{ orders: { order: { id: string }; delay_reason: string }[] }>(
      'GET',
      '/api/admin/orders',
      { token: await h.adminToken() },
    );
    expect(res.body.orders.find((o) => o.order.id === order.id)?.delay_reason).toBe(
      'AWAITING_PAYMENT',
    );
    expect((await h.call('GET', '/api/admin/orders', { token: customer.token })).status).toBe(403);
  });
});

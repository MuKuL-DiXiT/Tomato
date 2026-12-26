import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sign } from '../../src/modules/payments/index.js';
import {
  WEBHOOK_SECRET,
  startHarness,
  type Harness,
  type OrderJson,
  type TestActor,
} from '../helpers/harness.js';

let h: Harness;
let customer: TestActor;
let restaurant: TestActor;
beforeAll(async () => {
  h = await startHarness();
  const a = await h.actors({ restaurants: 1, customers: 1 });
  customer = a.customers[0]!;
  restaurant = a.restaurants[0]!;
});
afterAll(() => h.stop());

const now = () => Math.floor(Date.now() / 1000);
const statusOf = async (o: OrderJson) => (await h.getOrder(o.id)).payment_status;
const post = (raw: string, signature?: string) =>
  h.call<{ error?: { code: string } }>('POST', '/api/payments/webhook', {
    body: raw,
    headers: signature ? { 'x-signature': signature } : {},
  });

describe('payment webhook', () => {
  it('marks the order paid', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const res = await h.webhook(h.paymentEvent(order));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: false, applied: true });
    expect(await statusOf(order)).toBe('PAID');
  });

  it('rejects forged, stale, future, tampered and unsigned events', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const event = h.paymentEvent(order);
    const raw = JSON.stringify(event);
    const good = sign(WEBHOOK_SECRET, now(), Buffer.from(raw));
    const tampered = JSON.stringify({ ...event, id: 'other' });
    const responses = [
      await h.webhook(event, { secret: 'not-the-secret' }),
      await h.webhook(event, { at: now() - 301 }),
      await h.webhook(event, { at: now() + 305 }),
      await post(tampered, good),
      await post(`${raw} `, good),
      await post(raw),
      await post(raw, 't=1,v1=zz'),
      await post('', good),
    ];
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.error!.code).toBe('INVALID_SIGNATURE');
    }
    expect(await statusOf(order)).toBe('UNPAID');
    expect((await post(raw, good)).status).toBe(200);
  });

  it('applies one of many parallel replays', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const event = h.paymentEvent(order);
    const results = await Promise.all(Array.from({ length: 15 }, () => h.webhook(event)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.filter((r) => r.body.applied)).toHaveLength(1);
    expect(results.filter((r) => r.body.duplicate)).toHaveLength(14);
    const paid = await h.query(`SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'paid'`, [
      order.id,
    ]);
    expect(paid).toHaveLength(1);
  });

  it('survives different events for one order in parallel', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => h.webhook(h.paymentEvent(order))),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.filter((r) => r.body.applied)).toHaveLength(1);
  });

  it('checks the order, the amount and the status, and a rejected event can be retried', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const id = randomUUID();
    const wrong = await h.webhook(h.paymentEvent({ id: order.id, total: order.total - 1 }, id));
    expect(wrong.status).toBe(422);
    expect(await statusOf(order)).toBe('UNPAID');
    expect((await h.webhook(h.paymentEvent({ id: order.id, total: 1.5 }))).status).toBe(400);
    expect((await h.webhook(h.paymentEvent({ id: randomUUID(), total: 1 }))).status).toBe(404);
    expect((await h.webhook(h.paymentEvent({ id: 'nope', total: 1 }))).status).toBe(404);
    expect((await h.webhook(h.paymentEvent(order, id))).body.applied).toBe(true);

    const cancelled = await h.placeOrder(customer, restaurant);
    await h.mustSetStatus(customer, cancelled.id, 'CANCELLED');
    expect((await h.webhook(h.paymentEvent(cancelled))).status).toBe(409);
    expect(await statusOf(cancelled)).toBe('UNPAID');
  });

  it('never leaves a cancelled order PAID when payment and cancel race', async () => {
    for (let i = 0; i < 10; i++) {
      const order = await h.placeOrder(customer, restaurant);
      await Promise.all([
        h.webhook(h.paymentEvent(order)),
        h.setStatus(customer, order.id, 'CANCELLED'),
      ]);
      const after = await h.getOrder(order.id);
      expect(after.status).toBe('CANCELLED');
      expect(['UNPAID', 'REFUND_PENDING']).toContain(after.payment_status);
    }
  });

  it('acknowledges other event types without effect', async () => {
    const res = await h.webhook({ id: randomUUID(), type: 'payment.failed', data: {} });
    expect(res.body).toEqual({ received: true, duplicate: false, applied: false });
  });
});

describe('mock provider', () => {
  it('pays through the real webhook, only for the owner and only once', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const pay = (token: string) =>
      h.call<OrderJson>('POST', '/api/payments/mock/pay', { token, body: { order_id: order.id } });
    expect((await pay(restaurant.token)).status).toBe(403);
    expect((await pay(customer.token)).body.payment_status).toBe('PAID');
    expect((await pay(customer.token)).status).toBe(409);
  });
});

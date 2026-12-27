import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness, type Harness, type OrderJson, type TestActor } from '../helpers/harness.js';

let h: Harness;
let adminToken: string;
let customer: TestActor;
let restaurant: TestActor;

beforeAll(async () => {
  h = await startHarness();
  const actors = await h.actors({ customers: 1, restaurants: 1 });
  customer = actors.customers[0]!;
  restaurant = actors.restaurants[0]!;
  adminToken = await h.adminToken();
});
afterAll(() => h.stop());

describe('phase 2: admin riders and refund reconciliation', () => {
  it('allows admin to create and list riders', async () => {
    const created = await h.call<{
      id: string;
      name: string;
      email: string;
      capacity: number;
      load: number;
    }>('POST', '/api/admin/riders', {
      token: adminToken,
      body: {
        name: 'Kiran Rider',
        email: 'kiran@demo.test',
        password: 'password123',
        capacity: 3,
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.capacity).toBe(3);

    const list = await h.call<{ riders: { id: string; capacity: number }[] }>(
      'GET',
      '/api/admin/riders',
      { token: adminToken },
    );
    expect(list.status).toBe(200);
    expect(list.body.riders.some((r) => r.id === created.body.id)).toBe(true);
  });

  it('reconciles REFUND_PENDING orders to REFUNDED via mock provider webhook', async () => {
    const order = await h.placeOrder(customer, restaurant);
    const paid = await h.call<OrderJson>('POST', '/api/payments/mock/pay', {
      token: customer.token,
      body: { order_id: order.id },
    });
    expect(paid.status).toBe(200);
    const cancelled = await h.mustSetStatus(customer, order.id, 'CANCELLED');
    expect(cancelled.payment_status).toBe('REFUND_PENDING');

    const rec = await h.call<{ checked: number; refunded: number }>(
      'POST',
      '/api/admin/payments/reconcile',
      { token: adminToken },
    );
    expect(rec.status).toBe(200);
    expect(rec.body.checked).toBeGreaterThanOrEqual(1);
    expect(rec.body.refunded).toBeGreaterThanOrEqual(1);

    const after = await h.call<OrderJson>('GET', `/api/orders/${order.id}`, {
      token: customer.token,
    });
    expect(after.body.payment_status).toBe('REFUNDED');
  });
});

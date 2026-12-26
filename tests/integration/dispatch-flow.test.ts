import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offsetKm } from '../../src/platform/geo.js';
import { NEAR, startHarness, waitFor, type Harness, type TestActor } from '../helpers/harness.js';

// The real worker, queue and timers, with short intervals.
let h: Harness;
let customer: TestActor;
let restaurant: TestActor;
beforeAll(async () => {
  h = await startHarness({
    PROCESS_ROLE: 'all',
    OFFER_TTL_SECONDS: '1',
    DISPATCH_ROUND_COOLDOWN_SECONDS: '0.3',
    DISPATCH_RETRY_BASE_MS: '200',
    DISPATCH_SWEEP_INTERVAL_MS: '300',
  });
  const a = await h.actors({ restaurants: 1, customers: 1 });
  customer = a.customers[0]!;
  restaurant = a.restaurants[0]!;
});
let riders: TestActor[] = [];
beforeEach(() => {
  riders = [];
});
afterEach(async () => {
  for (const r of riders) await h.c.location.goOffline(r.id);
  await waitFor(
    async () => (await h.query(`SELECT 1 FROM offers WHERE status = 'PENDING'`)).length === 0,
    'open offers to expire',
  );
  await h.expectBooksBalanced();
  await h.query(`DELETE FROM dispatch_state`);
  await h.query(
    `UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE status = 'READY' AND rider_id IS NULL`,
  );
});
afterAll(() => h.stop());

async function online(count: number, capacity: number) {
  riders = (await h.actors({ riders: count, rider_capacity: capacity })).riders;
  await Promise.all(riders.map((r, i) => h.ping(r, offsetKm(NEAR, 0.2 * (i + 1), 180))));
  return riders;
}
const nextOffer = (rider: TestActor) =>
  waitFor(async () => (await h.offersOf(rider))[0], `an offer for ${rider.id}`);

describe('dispatch with the real queue', () => {
  it('offers a READY order, expires it, and asks the next nearest rider', async () => {
    const [first, second] = (await online(2, 2)) as [TestActor, TestActor];
    const order = await h.readyOrder(customer, restaurant);
    const offer = await nextOffer(first);
    expect(offer.order_id).toBe(order.id);
    const next = await nextOffer(second);
    expect(next.order_id).toBe(order.id);
    expect((await h.accept(first, offer.offer_id)).body.error!.code).toBe('OFFER_EXPIRED');
    expect((await h.accept(second, next.offer_id)).status).toBe(200);
  });

  it('starts a new round when nobody answers', async () => {
    const [only] = (await online(1, 1)) as [TestActor];
    const order = await h.readyOrder(customer, restaurant);
    const first = await nextOffer(only);
    const second = await waitFor(
      async () => (await h.offersOf(only)).find((o) => o.offer_id !== first.offer_id),
      'a second round',
    );
    expect(second.order_id).toBe(order.id);
    expect((await h.accept(only, second.offer_id)).status).toBe(200);
  });

  it('finds a rider who comes online after the order was ready', async () => {
    const order = await h.readyOrder(customer, restaurant);
    await waitFor(
      async () =>
        (await h.query('SELECT 1 FROM dispatch_state WHERE order_id=$1', [order.id])).length,
      'a first miss',
    );
    const [late] = (await online(1, 1)) as [TestActor];
    expect((await nextOffer(late)).order_id).toBe(order.id);
  });

  it('drains twelve waiting orders through one rider with two slots, oldest first', async () => {
    const orders: string[] = [];
    for (let i = 0; i < 12; i++) orders.push((await h.readyOrder(customer, restaurant)).id);
    const [rider] = (await online(1, 2)) as [TestActor];
    const taken: string[] = [];
    while (taken.length < orders.length) {
      const offer = await nextOffer(rider);
      const accepted = await h.accept(rider, offer.offer_id);
      if (accepted.status !== 200) continue;
      taken.push(offer.order_id);
      await h.mustSetStatus(rider, offer.order_id, 'PICKED_UP');
      await h.mustSetStatus(rider, offer.order_id, 'DELIVERED');
    }
    expect(new Set(taken)).toEqual(new Set(orders));
    expect(orders.slice(0, 3)).toContain(taken[0]);
  });

  it('repairs a READY order whose job was lost', async () => {
    const [rider] = (await online(1, 1)) as [TestActor];
    const order = await h.placeOrder(customer, restaurant);
    // Written straight to the table, as if the process died before it could enqueue the job.
    await h.query(
      `UPDATE orders SET status = 'READY', payment_status = 'PAID', ready_at = now() WHERE id = $1`,
      [order.id],
    );
    expect((await nextOffer(rider)).order_id).toBe(order.id);
  });

  it('repairs an overdue offer whose expiry job was lost', async () => {
    const [first] = (await online(2, 1)) as [TestActor, TestActor];
    const order = await h.readyOrder(customer, restaurant);
    const offer = await nextOffer(first);
    for (const id of await h.c.redis.zrange('bull:dispatch:delayed', 0, -1)) {
      const name = await h.c.redis.hget(`bull:dispatch:${id}`, 'name');
      if (name === 'expire-offer') await h.c.redis.zrem('bull:dispatch:delayed', id);
    }
    const [row] = await waitFor(async () => {
      const rows = await h.query<{ status: string }>(
        `SELECT status FROM offers WHERE id = $1 AND status = 'EXPIRED'`,
        [offer.offer_id],
      );
      return rows.length > 0 && rows;
    }, 'the sweeper to expire the offer');
    expect(row!.status).toBe('EXPIRED');
    expect((await h.getOrder(order.id)).status).toBe('READY');
  });

  it('recovers when Redis loses everything, including its own schedule', async () => {
    const [rider] = (await online(1, 1)) as [TestActor];
    await h.c.redis.flushall();
    const order = await h.placeOrder(customer, restaurant);
    await h.query(
      `UPDATE orders SET status = 'READY', payment_status = 'PAID', ready_at = now() WHERE id = $1`,
      [order.id],
    );
    await h.ping(rider);
    // Drop the wake-up that the ping caused, so only a revived sweeper can find the order.
    await h.c.redis.del('bull:dispatch:wait', 'bull:dispatch:de:drain');
    expect((await nextOffer(rider)).order_id).toBe(order.id);
  });
});

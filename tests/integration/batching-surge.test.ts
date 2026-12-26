import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offsetKm } from '../../src/platform/geo.js';
import { startHarness, waitFor, type Harness, type TestActor } from '../helpers/harness.js';

let h: Harness;
let customer: TestActor;
let restaurant: TestActor;
let pickup: { lat: number; lng: number };
beforeAll(async () => {
  h = await startHarness({ BATCH_MAX_DROP_KM: '1', DISPATCH_RADIUS_KM: '3' });
  const a = await h.actors({ restaurants: 1, customers: 1 });
  customer = a.customers[0]!;
  restaurant = a.restaurants[0]!;
  pickup = (await h.placeOrder(customer, restaurant))['pickup'] as typeof pickup;
});
beforeEach(async () => {
  await h.c.redis.flushall();
  await h.query(`UPDATE orders SET status = 'CANCELLED' WHERE status = 'READY' AND rider_id IS NULL
    AND id NOT IN (SELECT order_id FROM offers WHERE status = 'PENDING')`);
});
afterEach(() => h.expectBooksBalanced());
afterAll(() => h.stop());

const search = (id: string) => h.c.dispatch.dispatcher.search(id);
const drop = (km: number, bearing = 90) => offsetKm(pickup, km, bearing);
const readyTo = (to: { lat: number; lng: number }) =>
  h.readyOrder(customer, restaurant, { drop: to });
async function riderAt(km: number, capacity = 2): Promise<TestActor> {
  const [rider] = (await h.actors({ riders: 1, rider_capacity: capacity })).riders;
  await h.ping(rider!, offsetKm(pickup, km, 180));
  return rider!;
}
async function take(rider: TestActor, orderId: string) {
  const offer = (await h.offersOf(rider)).find((o) => o.order_id === orderId);
  expect((await h.accept(rider, offer!.offer_id)).status).toBe(200);
}

/** The reading is reused for a second, so wait until it reflects what the test just did. */
const untilSurgeIs = (active: boolean, waiting: number) =>
  waitFor(async () => {
    const { surge } = await h.c.dispatch.service.overview();
    return surge.active === active && surge.waiting === waiting;
  }, `surge=${active} with ${waiting} waiting`);

describe('batching', () => {
  it('adds a nearby order before pickup, returns ordered stops, and refuses after pickup', async () => {
    const rider = await riderAt(0.5, 3);
    const first = await readyTo(drop(3));
    expect(await search(first.id)).toBe('OFFERED');
    await take(rider, first.id);

    const elsewhere = await readyTo(drop(3, 270));
    expect(await search(elsewhere.id)).toBe('NO_RIDER');

    const second = await readyTo(drop(2.5));
    expect(await search(second.id)).toBe('OFFERED');
    await take(rider, second.id);
    const board = await h.call<{ stops: { type: string; order_id: string }[] }>(
      'GET',
      `/api/riders/${rider.id}/board`,
      { token: rider.token },
    );
    const stops = board.body.stops;
    expect(stops.map((s) => s.type)).toEqual(['PICKUP', 'PICKUP', 'DROP', 'DROP']);
    expect(stops.slice(2).map((s) => s.order_id)).toEqual([second.id, first.id]);

    // The far customer waits for the near drop as well, so their ETA is the longer one.
    const eta = async (id: string) =>
      (await h.c.tracking.eta(await h.c.orders.get(id))).eta_seconds!;
    expect(await eta(first.id)).toBeGreaterThan(await eta(second.id));

    await h.mustSetStatus(rider, first.id, 'PICKED_UP');
    const third = await readyTo(drop(2.8));
    expect(await search(third.id)).toBe('NO_RIDER');
  });

  it('normally prefers an idle rider, even one further away', async () => {
    const busy = await riderAt(0.2);
    const first = await readyTo(drop(2));
    await search(first.id);
    await take(busy, first.id);
    const idle = await riderAt(1.5);
    const second = await readyTo(drop(2));
    expect(await search(second.id)).toBe('OFFERED');
    expect(await h.offersOf(idle)).toHaveLength(1);
  });
});

describe('surge', () => {
  it('starts when waiting orders exceed free slots, prefers batching and shows on admin', async () => {
    const busy = await riderAt(1);
    const first = await readyTo(drop(2));
    await search(first.id);
    await take(busy, first.id);
    const idle = await riderAt(0.2, 1);
    const orders = [];
    for (let i = 0; i < 4; i++) orders.push(await readyTo(drop(2)));
    await untilSurgeIs(true, 4);

    const admin = await h.call<{
      surge: object;
      riders: { id: string; load: number; online: boolean }[];
    }>('GET', '/api/admin/dispatch', { token: await h.adminToken() });
    expect(admin.body.surge).toEqual({ active: true, waiting: 4, free_slots: 2 });
    expect(admin.body.riders.find((r) => r.id === busy.id)).toMatchObject({
      load: 1,
      online: true,
    });

    expect(await search(orders[0]!.id)).toBe('OFFERED');
    expect(await h.offersOf(busy)).toHaveLength(1);
    expect(await h.offersOf(idle)).toHaveLength(0);
  });

  it('looks further away during a surge', async () => {
    const far = await riderAt(5, 1);
    const quiet = await readyTo(drop(1));
    await untilSurgeIs(false, 1);
    expect(await search(quiet.id)).toBe('NO_RIDER');
    const second = await readyTo(drop(1));
    await untilSurgeIs(true, 2);
    expect(await search(second.id)).toBe('OFFERED');
    expect(await h.offersOf(far)).toHaveLength(1);
  });

  it('gives a freed slot to the order that has waited longest', async () => {
    const orders = [];
    for (let i = 0; i < 3; i++) orders.push(await readyTo(drop(1)));
    const rider = await riderAt(0.5, 1);
    await h.c.dispatch.dispatcher.drainWaiting();
    expect((await h.offersOf(rider)).map((o) => o.order_id)).toEqual([orders[0]!.id]);
  });
});

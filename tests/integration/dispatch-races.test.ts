import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offsetKm } from '../../src/platform/geo.js';
import { NEAR, startHarness, type Harness, type TestActor } from '../helpers/harness.js';

// No worker runs in this file. Each test starts dispatch itself, so it controls the interleaving.
let h: Harness;
let customer: TestActor;
let restaurant: TestActor;
let admin: { token: string };
beforeAll(async () => {
  // Orders left over from earlier tests would otherwise switch surge on and widen the search.
  h = await startHarness({ SURGE_RADIUS_MULTIPLIER: '1' });
  const a = await h.actors({ restaurants: 1, customers: 1 });
  customer = a.customers[0]!;
  restaurant = a.restaurants[0]!;
  admin = { token: await h.adminToken() };
});
beforeEach(() => h.c.redis.flushall());
afterEach(() => h.expectBooksBalanced());
afterAll(() => h.stop());

const times = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const search = (orderId: string) => h.c.dispatch.dispatcher.search(orderId);
const ready = () => h.readyOrder(customer, restaurant);

/** Online riders, each 0.1 km further from the restaurant (which is north of NEAR). */
async function onlineRiders(count: number, capacity = 2): Promise<TestActor[]> {
  const { riders } = await h.actors({ riders: count, rider_capacity: capacity });
  await Promise.all(riders.map((r, i) => h.ping(r, offsetKm(NEAR, 0.1 * (i + 1), 180))));
  return riders;
}
async function offeredOrder(rider: TestActor) {
  const order = await ready();
  expect(await search(order.id)).toBe('OFFERED');
  const offer = (await h.offersOf(rider)).find((o) => o.order_id === order.id);
  return { order, offerId: offer!.offer_id };
}
const makeOverdue = (offerId: string) =>
  h.query(`UPDATE offers SET expires_at = now() - interval '1 ms' WHERE id = $1`, [offerId]);
const loadOf = async (rider: TestActor) =>
  (await h.query<{ load: number }>('SELECT load FROM riders WHERE id = $1', [rider.id]))[0]!.load;

describe('database guarantees', () => {
  it('refuses a second pending or accepted offer and an overfull rider, whatever the code does', async () => {
    const [a, b] = (await onlineRiders(2)) as [TestActor, TestActor];
    const order = await ready();
    const insert = (rider: TestActor, status: string) =>
      h.query(
        `INSERT INTO offers (id, order_id, rider_id, status, round, distance_m, expires_at, resolved_at)
         VALUES ($1, $2, $3, $4::text, 1, 0, now(), CASE WHEN $4::text <> 'PENDING' THEN now() END)`,
        [randomUUID(), order.id, rider.id, status],
      );
    for (const status of ['PENDING', 'ACCEPTED']) {
      await insert(a, status);
      await expect(insert(b, status)).rejects.toThrow(/offers_one_/);
    }
    await expect(h.query('UPDATE riders SET load = 3 WHERE id = $1', [a.id])).rejects.toThrow(
      /riders_load_within_capacity/,
    );
    await expect(h.query('UPDATE riders SET load = -1 WHERE id = $1', [a.id])).rejects.toThrow(
      /riders_load_within_capacity/,
    );
    await h.query('DELETE FROM offers WHERE order_id = $1', [order.id]);
  });
});

describe('offering', () => {
  it('asks the nearest online rider', async () => {
    const [near, far] = (await onlineRiders(2)) as [TestActor, TestActor];
    const { order } = await offeredOrder(near);
    expect(await h.offersOf(near)).toEqual([
      { offer_id: expect.any(String) as string, order_id: order.id },
    ]);
    expect(await h.offersOf(far)).toEqual([]);
  });

  it('makes one offer when 20 dispatch jobs run for one order', async () => {
    await onlineRiders(5);
    const order = await ready();
    const results = await Promise.all(times(20, () => search(order.id)));
    expect(results.filter((r) => r === 'OFFERED')).toHaveLength(1);
    const rows = await h.query('SELECT 1 FROM offers WHERE order_id = $1', [order.id]);
    expect(rows).toHaveLength(1);
  });

  it('never exceeds capacity when 20 orders compete for one rider', async () => {
    const [rider] = (await onlineRiders(1, 3)) as [TestActor];
    const orders = await Promise.all(times(20, ready));
    // Contention is allowed to make a job retry, so run every order a few times.
    for (let round = 0; round < 4; round++) await Promise.all(orders.map((o) => search(o.id)));
    expect(await loadOf(rider)).toBe(3);
    const offers = await h.offersOf(rider);
    expect(offers).toHaveLength(3);
    const accepted = await Promise.all(offers.map((o) => h.accept(rider, o.offer_id)));
    expect(accepted.map((r) => r.status)).toEqual([200, 200, 200]);
    await Promise.all(orders.map((o) => search(o.id)));
    expect(await h.offersOf(rider)).toEqual([]);
    expect(await loadOf(rider)).toBe(3);
  });

  it('spreads parallel orders over riders without giving any order twice', async () => {
    const riders = await onlineRiders(10, 1);
    const orders = await Promise.all(times(10, ready));
    for (let round = 0; round < 6; round++) await Promise.all(orders.map((o) => search(o.id)));
    const offered = (await Promise.all(riders.map((r) => h.offersOf(r)))).flat();
    expect(new Set(offered.map((o) => o.order_id)).size).toBe(10);
    expect(offered).toHaveLength(10);
  });

  it('does not offer an order that is cancelled at the same moment', async () => {
    for (let i = 0; i < 15; i++) {
      const [rider] = (await onlineRiders(1)) as [TestActor];
      const order = await ready();
      await Promise.all([search(order.id), h.mustSetStatus(admin, order.id, 'CANCELLED')]);
      expect(await h.offersOf(rider)).toEqual([]);
      expect(await loadOf(rider)).toBe(0);
      await h.c.redis.flushall();
    }
  });
});

describe('accepting', () => {
  it('has one winner under parallel accepts, and the winner may repeat', async () => {
    const [winner, other] = (await onlineRiders(2)) as [TestActor, TestActor];
    const { order, offerId } = await offeredOrder(winner);
    const results = await Promise.all(
      times(20, (i) => h.accept(i % 4 === 0 ? other : winner, offerId)),
    );
    results.forEach((r, i) => expect(r.status).toBe(i % 4 === 0 ? 403 : 200));
    expect((await h.getOrder(order.id)).rider_id).toBe(winner.id);
    const events = await h.query(
      `SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'assigned'`,
      [order.id],
    );
    expect(events).toHaveLength(1);
    expect(await loadOf(winner)).toBe(1);

    await h.mustSetStatus(winner, order.id, 'PICKED_UP');
    expect((await h.accept(winner, offerId)).status).toBe(200);
  });

  it('answers a late accept with OFFER_EXPIRED although no expiry job has run', async () => {
    const [rider] = (await onlineRiders(1)) as [TestActor];
    const { order, offerId } = await offeredOrder(rider);
    await makeOverdue(offerId);
    const late = await h.accept(rider, offerId);
    expect(late.status).toBe(409);
    expect(late.body.error!.code).toBe('OFFER_EXPIRED');
    expect((await h.getOrder(order.id)).rider_id).toBeNull();
    expect(await h.offersOf(rider)).toEqual([]);

    await Promise.all(times(10, () => h.c.dispatch.offers.expire(offerId)));
    expect(await loadOf(rider)).toBe(0);
    expect((await h.accept(rider, offerId)).body.error!.code).toBe('OFFER_EXPIRED');
  });

  it('stays consistent when accept races expiry', async () => {
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const [rider] = (await onlineRiders(1)) as [TestActor];
      const { order, offerId } = await offeredOrder(rider);
      // The offer runs out somewhere inside the race, a little later in each run.
      await h.query(
        `UPDATE offers SET expires_at = clock_timestamp() + make_interval(secs => $2) WHERE id = $1`,
        [offerId, (i % 10) / 1000],
      );
      const [accepted] = await Promise.all([
        h.accept(rider, offerId),
        ...times(6, () => h.c.dispatch.offers.expire(offerId)),
      ]);
      seen.add(accepted.status);
      const after = await h.getOrder(order.id);
      expect(after.rider_id).toBe(accepted.status === 200 ? rider.id : null);
      if (accepted.status !== 200) expect(accepted.body.error!.code).toBe('OFFER_EXPIRED');
      await h.c.redis.flushall();
    }
    expect([...seen].every((s) => s === 200 || s === 409)).toBe(true);
  });

  it('stays consistent when accept races cancel', async () => {
    for (let i = 0; i < 25; i++) {
      const [rider] = (await onlineRiders(1)) as [TestActor];
      const { order, offerId } = await offeredOrder(rider);
      const [accepted, cancelled] = await Promise.all([
        h.accept(rider, offerId),
        h.setStatus(admin, order.id, 'CANCELLED'),
      ]);
      expect(cancelled.status).toBe(200);
      expect([200, 409]).toContain(accepted.status);
      const after = await h.getOrder(order.id);
      expect(after).toMatchObject({ status: 'CANCELLED', payment_status: 'REFUND_PENDING' });
      expect(await loadOf(rider)).toBe(0);
      await h.c.redis.flushall();
    }
  });

  it('stays consistent when accept, reject and expiry all race', async () => {
    for (let i = 0; i < 15; i++) {
      const [rider] = (await onlineRiders(1)) as [TestActor];
      const { order, offerId } = await offeredOrder(rider);
      if (i % 2) await makeOverdue(offerId);
      const [accepted] = await Promise.all([
        h.accept(rider, offerId),
        h.reject(rider, offerId),
        h.reject(rider, offerId),
        h.c.dispatch.offers.expire(offerId),
      ]);
      expect((await h.getOrder(order.id)).rider_id).toBe(accepted.status === 200 ? rider.id : null);
      expect(await loadOf(rider)).toBe(accepted.status === 200 ? 1 : 0);
      await h.c.redis.flushall();
    }
  });

  it('answers 404 for an unknown offer and 409 for a cancelled one', async () => {
    const [rider] = (await onlineRiders(1)) as [TestActor];
    expect((await h.accept(rider, randomUUID())).status).toBe(404);
    const { order, offerId } = await offeredOrder(rider);
    await h.mustSetStatus(admin, order.id, 'CANCELLED');
    expect((await h.accept(rider, offerId)).body.error!.code).toBe('OFFER_CANCELLED');
  });
});

describe('releasing capacity', () => {
  it('releases once when delivery is reported many times in parallel', async () => {
    const [rider] = (await onlineRiders(1)) as [TestActor];
    const { order, offerId } = await offeredOrder(rider);
    await h.accept(rider, offerId);
    await h.mustSetStatus(rider, order.id, 'PICKED_UP');
    const results = await Promise.all(times(8, () => h.setStatus(rider, order.id, 'DELIVERED')));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await loadOf(rider)).toBe(0);
  });

  it('releases when an admin cancels an assigned order', async () => {
    const [rider] = (await onlineRiders(1)) as [TestActor];
    const { order, offerId } = await offeredOrder(rider);
    await h.accept(rider, offerId);
    await h.mustSetStatus(admin, order.id, 'CANCELLED');
    expect(await loadOf(rider)).toBe(0);
  });
});

describe('rounds', () => {
  it('asks each rider once per round, then starts over only after the cooldown', async () => {
    const riders = await onlineRiders(3);
    const order = await ready();
    for (const rider of riders) {
      expect(await search(order.id)).toBe('OFFERED');
      const [offer] = await h.offersOf(rider);
      expect(offer?.order_id).toBe(order.id);
      expect((await h.reject(rider, offer!.offer_id)).status).toBe(200);
      expect((await h.reject(rider, offer!.offer_id)).status).toBe(200);
    }
    expect(await search(order.id)).toBe('ROUND_EXHAUSTED');
    // Another wake during the cooldown changes nothing.
    expect(await search(order.id)).toBe('ROUND_EXHAUSTED');
    await h.query(
      `UPDATE dispatch_state SET next_attempt_at = now() - interval '1 second' WHERE order_id = $1`,
      [order.id],
    );
    expect(await search(order.id)).toBe('OFFERED');
    expect(await h.offersOf(riders[0]!)).toHaveLength(1);
  });

  it('widens the radius until it finds a distant rider', async () => {
    const { riders } = await h.actors({ riders: 1 });
    await h.ping(riders[0]!, offsetKm(NEAR, 15, 90));
    const order = await ready();
    expect(await search(order.id)).toBe('NO_RIDER');
    expect(await search(order.id)).toBe('NO_RIDER');
    // Two misses reach 10 km at most. A wake adds no miss, so let the scheduled retry come due.
    for (const outcome of ['NO_RIDER', 'OFFERED']) {
      await h.query('UPDATE dispatch_state SET next_attempt_at = now() WHERE order_id = $1', [
        order.id,
      ]);
      expect(await search(order.id)).toBe(outcome);
    }
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { offsetKm } from '../../src/platform/geo.js';
import { NEAR, startHarness, type Harness, type TestActor } from '../helpers/harness.js';

let h: Harness;
let riders: TestActor[];
beforeAll(async () => {
  h = await startHarness();
  riders = (await h.actors({ riders: 3 })).riders;
});
beforeEach(() => h.c.redis.flushall());
afterAll(() => h.stop());

const ping = (rider: TestActor, body: unknown, id = rider.id) =>
  h.call('POST', `/api/riders/${id}/location`, { token: rider.token, body });

describe('location ingestion', () => {
  it('stores a ping without touching Postgres', async () => {
    const connect = vi.spyOn(h.c.database.pool, 'connect');
    const query = vi.spyOn(h.c.database.pool, 'query');
    const res = await ping(riders[0]!, NEAR);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ rider_id: riders[0]!.id, ...NEAR });
    expect(connect).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(await h.c.location.get(riders[0]!.id)).toMatchObject({ ...NEAR, online: true });
  });

  it('rejects invalid coordinates and other riders', async () => {
    const rider = riders[0]!;
    const bad = [
      {},
      { lat: 91, lng: 0 },
      { lat: -86, lng: 0 },
      { lat: 0, lng: 181 },
      { lat: '12', lng: 77 },
      { lat: null, lng: 77 },
      [],
    ];
    for (const body of bad) expect((await ping(rider, body)).status).toBe(400);
    expect((await ping(rider, '{"lat": 1e999, "lng": 0}')).status).toBe(400);
    expect((await ping(rider, NEAR, riders[1]!.id)).status).toBe(403);
    expect(await h.c.location.onlineIds()).toEqual([]);
  });

  it('finds the nearest online riders first and skips silent ones', async () => {
    const [near, mid, silent] = riders as [TestActor, TestActor, TestActor];
    await ping(mid, offsetKm(NEAR, 2, 90));
    await ping(near, offsetKm(NEAR, 1, 0));
    await ping(silent, offsetKm(NEAR, 0.1, 0));
    await h.c.redis.zadd('riders:last_seen', Date.now() - 61_000, silent.id);

    const { riders: found } = await h.c.location.nearby(NEAR, 5, 10);
    expect(found.map((r) => r.riderId)).toEqual([near.id, mid.id]);
    expect(found[0]!.distanceKm).toBeCloseTo(1, 1);
    expect((await h.c.location.nearby(NEAR, 1.5, 10)).riders).toHaveLength(1);
    expect((await h.c.location.nearby(NEAR, 5, 2)).more).toBe(true);
  });

  it('sweeps riders that were silent for 60 s and keeps the rest', async () => {
    const [a, b] = riders as [TestActor, TestActor];
    await ping(a, NEAR);
    await ping(b, NEAR);
    await h.c.redis.zadd('riders:last_seen', Date.now() - 60_500, a.id);
    expect(await h.c.location.sweepOffline()).toEqual([a.id]);
    expect(await h.c.redis.zrange('riders:geo', 0, -1)).toEqual([b.id]);
    expect((await h.c.location.get(b.id))?.online).toBe(true);
  });

  it('goes offline on request', async () => {
    const rider = riders[0]!;
    await ping(rider, NEAR);
    await h.call('POST', `/api/riders/${rider.id}/offline`, { token: rider.token });
    expect((await h.c.location.nearby(NEAR, 5, 10)).riders).toEqual([]);
  });

  it('smooths speed and ignores standing still and GPS jumps', async () => {
    const id = riders[0]!.id;
    const start = 1_800_000_000_000;
    const clock = vi.spyOn(Date, 'now');
    const at = async (seconds: number, km: number) => {
      clock.mockReturnValue(start + seconds * 1000);
      await h.c.location.record(id, offsetKm(NEAR, km, 0));
    };
    await at(0, 0);
    expect((await h.c.location.get(id))!.speedKmh).toBeNull();
    await at(60, 0.5); // 30 km/h
    expect((await h.c.location.get(id))!.speedKmh).toBeCloseTo(30, 0);
    await at(120, 0.5); // standing
    await at(125, 5); // jump
    expect((await h.c.location.get(id))!.speedKmh).toBeCloseTo(30, 0);
    await at(185, 4); // 60 km/h
    expect((await h.c.location.get(id))!.speedKmh).toBeCloseTo(39, 0);
    clock.mockRestore();
  });
});

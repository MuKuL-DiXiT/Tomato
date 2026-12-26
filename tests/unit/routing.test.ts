import { describe, expect, it } from 'vitest';
import { planRoute, type RouteJob } from '../../src/modules/dispatch/routing.js';
import { offsetKm } from '../../src/platform/geo.js';

const origin = { lat: 12.97, lng: 77.59 };
const east = (km: number) => offsetKm(origin, km, 90);
const job = (orderId: string, pickup: number, drop: number, pickedUp = false): RouteJob => ({
  orderId,
  pickup: east(pickup),
  drop: east(drop),
  pickedUp,
});
const names = (r: ReturnType<typeof planRoute>) => r.stops.map((s) => `${s.type} ${s.orderId}`);

describe('planRoute', () => {
  it('is empty without orders', () => {
    expect(planRoute(origin, [])).toEqual({ stops: [], km: 0 });
  });
  it('takes the shortest sequence that picks up before dropping', () => {
    const route = planRoute(origin, [job('a', 1, 4), job('b', 2, 3)]);
    expect(names(route)).toEqual(['PICKUP a', 'PICKUP b', 'DROP b', 'DROP a']);
    expect(route.km).toBeCloseTo(4, 1);
  });
  it('skips the pickup of a collected order', () => {
    expect(names(planRoute(origin, [job('a', 1, 2, true)]))).toEqual(['DROP a']);
  });
  it('still keeps pickups before drops above the exact limit', () => {
    const jobs = Array.from({ length: 7 }, (_, i) => job(String(i), 7 - i, i));
    const order = names(planRoute(origin, jobs));
    expect(order).toHaveLength(14);
    for (const j of jobs)
      expect(order.indexOf(`PICKUP ${j.orderId}`)).toBeLessThan(order.indexOf(`DROP ${j.orderId}`));
  });
  it('works without a known start', () => {
    expect(planRoute(null, [job('a', 1, 2)]).km).toBeCloseTo(1, 1);
  });
});

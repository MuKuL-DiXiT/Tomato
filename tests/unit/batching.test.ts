import { describe, expect, it } from 'vitest';
import { batchDetourKm, type BatchConfig } from '../../src/modules/dispatch/batching.js';
import type { RouteJob } from '../../src/modules/dispatch/routing.js';
import { offsetKm } from '../../src/platform/geo.js';

const origin = { lat: 12.97, lng: 77.59 };
const config: BatchConfig = {
  BATCH_ENABLED: true,
  BATCH_MAX_PICKUP_KM: 1,
  BATCH_MAX_DROP_KM: 2,
  BATCH_MAX_DETOUR_KM: 1.5,
};
const job = (pickup: number, drop: number, pickedUp = false, bearing = 90): RouteJob => ({
  orderId: `${pickup}-${drop}`,
  pickup: offsetKm(origin, pickup, 90),
  drop: offsetKm(origin, drop, bearing),
  pickedUp,
});

describe('batchDetourKm', () => {
  it('is nearly free for an order on the way', () => {
    expect(batchDetourKm(origin, [job(1, 4)], job(1.2, 3.5), config)).toBeCloseTo(0, 1);
  });
  it('refuses once something is picked up, or when stops are far apart', () => {
    expect(batchDetourKm(origin, [job(1, 4, true)], job(1.2, 3.5), config)).toBeNull();
    expect(batchDetourKm(origin, [job(1, 4)], job(2.5, 4), config)).toBeNull();
    expect(batchDetourKm(origin, [job(1, 4)], job(1, 7), config)).toBeNull();
  });
  it('refuses a detour over the limit even when both ends are close', () => {
    const sideways = job(1, 4, false, 65);
    expect(batchDetourKm(origin, [job(1, 4)], sideways, config)).toBeNull();
    const patient = { ...config, BATCH_MAX_DETOUR_KM: 3 };
    expect(batchDetourKm(origin, [job(1, 4)], sideways, patient)).toBeGreaterThan(1.5);
  });
  it('can be switched off', () => {
    const off = { ...config, BATCH_ENABLED: false };
    expect(batchDetourKm(origin, [job(1, 4)], job(1, 4), off)).toBeNull();
  });
});

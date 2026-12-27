import { describe, expect, it } from 'vitest';
import {
  delayReason,
  type DelayConfig,
  type DelayFacts,
} from '../../src/modules/tracking/delay.js';
import { etaSeconds, type EtaInput } from '../../src/modules/tracking/eta.js';
import { estimateRoadRoute } from '../../src/modules/tracking/routing.js';
import { offsetKm } from '../../src/platform/geo.js';

const config: DelayConfig = {
  ROAD_FACTOR: 1,
  DEFAULT_RIDER_SPEED_KMH: 20,
  RESTAURANT_ACCEPT_SLA_SECONDS: 180,
  RIDER_PICKUP_SLA_SECONDS: 900,
  DELAY_GRACE_SECONDS: 120,
};
const now = new Date('2030-01-01T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
const pickup = { lat: 12.97, lng: 77.59 };
const drop = offsetKm(pickup, 2, 90);

describe('ETA', () => {
  const order = (over: Partial<EtaInput['order']>): EtaInput['order'] => ({
    id: 'a',
    status: 'PLACED',
    acceptedAt: null,
    prepMinutes: 10,
    pickup,
    drop,
    riderId: null,
    ...over,
  });
  const travel = 360; // 2 km at 20 km/h

  it('counts prep down after acceptance and drops it once ready', () => {
    const at = (o: Partial<EtaInput['order']>) =>
      etaSeconds({ order: order(o), now, rider: null }, config);
    expect(at({})).toBeCloseTo(600 + travel, -1);
    expect(at({ status: 'ACCEPTED', acceptedAt: ago(240) })).toBeCloseTo(360 + travel, -1);
    expect(at({ status: 'ACCEPTED', acceptedAt: ago(9999) })).toBeCloseTo(travel, -1);
    expect(at({ status: 'READY' })).toBeCloseTo(travel, -1);
    expect(at({ status: 'DELIVERED' })).toBeNull();
    expect(at({ status: 'CANCELLED' })).toBeNull();
  });

  it('adds the approach, uses the rider speed, and includes stops for other orders', () => {
    const mine = [
      { ...pickup, type: 'PICKUP' as const, orderId: 'a' },
      { ...drop, type: 'DROP' as const, orderId: 'a' },
    ];
    const position = offsetKm(pickup, 1, 270);
    const base = { order: order({ status: 'READY', riderId: 'r' }), now };
    const direct = etaSeconds({ ...base, rider: { position, speedKmh: 30, stops: mine } }, config);
    expect(direct).toBeCloseTo(360, -1); // 3 km at 30 km/h
    const detour = { ...offsetKm(pickup, 1, 0), type: 'DROP' as const, orderId: 'b' };
    const batched = etaSeconds(
      { ...base, rider: { position, speedKmh: 30, stops: [mine[0]!, detour, mine[1]!] } },
      config,
    );
    expect(batched!).toBeGreaterThan(direct! + 100);
    const after = etaSeconds(
      { ...base, rider: { position, speedKmh: 30, stops: [...mine, detour] } },
      config,
    );
    expect(after).toBe(direct);
  });
});

describe('delay reason', () => {
  const reason = (order: Partial<DelayFacts['order']>, facts: Partial<DelayFacts> = {}) =>
    delayReason(
      {
        order: {
          status: 'PLACED',
          paymentStatus: 'PAID',
          riderId: null,
          paidAt: null,
          acceptedAt: null,
          assignedAt: null,
          pickedUpAt: null,
          prepMinutes: 10,
          pickup,
          drop,
          ...order,
        },
        hasLiveOffer: false,
        riderOnline: true,
        now,
        ...facts,
      },
      config,
    );

  it.each([
    ['AWAITING_PAYMENT', { paymentStatus: 'UNPAID' }, {}],
    ['NOT_DELAYED', { paidAt: ago(100) }, {}],
    ['RESTAURANT_SLOW', { paidAt: ago(200) }, {}],
    ['NOT_DELAYED', { status: 'ACCEPTED', acceptedAt: ago(700) }, {}],
    ['RESTAURANT_SLOW', { status: 'ACCEPTED', acceptedAt: ago(721) }, {}],
    ['NO_RIDER_AVAILABLE', { status: 'READY' }, {}],
    ['NOT_DELAYED', { status: 'READY' }, { hasLiveOffer: true }],
    ['NOT_DELAYED', { status: 'READY', riderId: 'r', assignedAt: ago(60) }, {}],
    ['RIDER_DELAYED', { status: 'READY', riderId: 'r', assignedAt: ago(901) }, {}],
    [
      'RIDER_DELAYED',
      { status: 'READY', riderId: 'r', assignedAt: ago(1) },
      { riderOnline: false },
    ],
    ['NOT_DELAYED', { status: 'PICKED_UP', riderId: 'r', pickedUpAt: ago(300) }, {}],
    ['RIDER_DELAYED', { status: 'PICKED_UP', riderId: 'r', pickedUpAt: ago(700) }, {}],
    ['NOT_DELAYED', { status: 'DELIVERED', riderId: 'r' }, { riderOnline: false }],
    ['NOT_DELAYED', { status: 'CANCELLED', paymentStatus: 'UNPAID' }, {}],
  ] as [string, Partial<DelayFacts['order']>, Partial<DelayFacts>][])(
    '%s for %j %j',
    (expected, order, facts) => expect(reason(order, facts)).toBe(expected),
  );
});

describe('estimateRoadRoute', () => {
  it('uses haversine fallback when osrm is unreachable or disabled', async () => {
    const res = await estimateRoadRoute([pickup, drop], 20, {
      ROUTING_PROVIDER: 'osrm',
      OSRM_BASE_URL: 'http://127.0.0.1:1',
      ROAD_FACTOR: 1.3,
      DEFAULT_RIDER_SPEED_KMH: 20,
    });
    expect(res.source).toBe('haversine');
    expect(res.distanceKm).toBeCloseTo(2.6, 1);
  });
});

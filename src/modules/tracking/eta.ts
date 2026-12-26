import { haversineKm, type LatLng } from '../../platform/geo.js';
import type { Order } from '../orders/index.js';

export interface EtaConfig {
  ROAD_FACTOR: number;
  DEFAULT_RIDER_SPEED_KMH: number;
}

export interface EtaInput {
  order: Pick<
    Order,
    'id' | 'status' | 'acceptedAt' | 'prepMinutes' | 'pickup' | 'drop' | 'riderId'
  >;
  now: Date;
  /** The assigned rider, where they are, and every stop they still have to make, in order. */
  rider: {
    position: LatLng | null;
    speedKmh: number | null;
    stops: (LatLng & { type: 'PICKUP' | 'DROP'; orderId: string })[];
  } | null;
}

export function travelSeconds(km: number, speedKmh: number | null, config: EtaConfig): number {
  return ((km * config.ROAD_FACTOR) / (speedKmh ?? config.DEFAULT_RIDER_SPEED_KMH)) * 3600;
}

/** Seconds of cooking left. The full time until the restaurant accepts, zero once it is READY. */
export function remainingPrepSeconds(order: EtaInput['order'], now: Date): number {
  const total = order.prepMinutes * 60;
  if (order.status === 'PLACED') return total;
  if (order.status !== 'ACCEPTED' || !order.acceptedAt) return 0;
  return Math.max(0, total - (now.getTime() - order.acceptedAt.getTime()) / 1000);
}

/**
 * ETA = remaining prep time + travel over the remaining stops up to this order's drop. A batched
 * customer therefore sees the time the rider spends on the other order. Null once it is over.
 */
export function etaSeconds(input: EtaInput, config: EtaConfig): number | null {
  return etaDetails(input, config).seconds;
}

export function etaDetails(
  input: EtaInput,
  config: EtaConfig,
): { seconds: number | null; distanceKm: number | null; speedKmh: number | null } {
  const { order, rider, now } = input;
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
    return { seconds: null, distanceKm: null, speedKmh: null };
  }

  const last = rider
    ? rider.stops.findIndex((s) => s.type === 'DROP' && s.orderId === order.id)
    : -1;
  // Without a rider the approach to the restaurant is unknown, so only the delivery leg counts.
  const path: LatLng[] =
    rider && last >= 0
      ? [...(rider.position ? [rider.position] : []), ...rider.stops.slice(0, last + 1)]
      : [order.pickup, order.drop];
  let km = 0;
  for (let i = 1; i < path.length; i++) km += haversineKm(path[i - 1]!, path[i]!);
  const speed = rider?.speedKmh ?? config.DEFAULT_RIDER_SPEED_KMH;
  return {
    seconds: Math.round(remainingPrepSeconds(order, now) + travelSeconds(km, speed, config)),
    distanceKm: Math.round(km * config.ROAD_FACTOR * 100) / 100,
    speedKmh: Math.round(speed * 10) / 10,
  };
}

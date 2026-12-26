import type { DelayReason, LatLng, OrderStatus } from './types';

/** The API sends money in minor units, for example paise. */
export const money = (minor: number, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const shortId = (id: string) => `#${id.slice(0, 6)}`;

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const DELAY_LABEL: Record<DelayReason, string> = {
  AWAITING_PAYMENT: 'Waiting for payment',
  RESTAURANT_SLOW: 'The kitchen is running late',
  NO_RIDER_AVAILABLE: 'Looking for a free rider',
  RIDER_DELAYED: 'The rider is running late',
  NOT_DELAYED: 'On time',
};

export const isActive = (status: OrderStatus) => status !== 'DELIVERED' && status !== 'CANCELLED';

const KM_PER_DEGREE = 111.32;
export function distanceKm(a: LatLng, b: LatLng): number {
  const dy = (b.lat - a.lat) * KM_PER_DEGREE;
  const dx = (b.lng - a.lng) * KM_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

export const CONSTANT_RIDER_SPEED_KMH = 30;
export const ROAD_FACTOR = 1.3;

export function estimateDeliveryMinutes(
  km: number,
  prepMinutes: number,
  speedKmh = CONSTANT_RIDER_SPEED_KMH,
): number {
  const travelMinutes = ((km * ROAD_FACTOR) / speedKmh) * 60;
  return Math.max(1, Math.round(prepMinutes + travelMinutes));
}

/** The point `km` further along the straight line from `from` to `to`, never past `to`. */
export function moveTowards(from: LatLng, to: LatLng, km: number): LatLng {
  const total = distanceKm(from, to);
  if (total <= km) return { lat: to.lat, lng: to.lng };
  const part = km / total;
  return {
    lat: from.lat + (to.lat - from.lat) * part,
    lng: from.lng + (to.lng - from.lng) * part,
  };
}

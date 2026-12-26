import { haversineKm, type LatLng } from '../../platform/geo.js';
import { planRoute, type RouteJob } from './routing.js';

export interface BatchConfig {
  BATCH_ENABLED: boolean;
  BATCH_MAX_PICKUP_KM: number;
  BATCH_MAX_DROP_KM: number;
  BATCH_MAX_DETOUR_KM: number;
}

/**
 * The extra distance if this rider also takes `extra`, or null when the two do not belong in one
 * trip: something is already picked up, the pickups or drops are far apart, or the detour is
 * over the limit.
 */
export function batchDetourKm(
  rider: LatLng,
  current: RouteJob[],
  extra: RouteJob,
  config: BatchConfig,
): number | null {
  if (!config.BATCH_ENABLED || current.some((job) => job.pickedUp)) return null;
  const close = current.every(
    (job) =>
      haversineKm(job.pickup, extra.pickup) <= config.BATCH_MAX_PICKUP_KM &&
      haversineKm(job.drop, extra.drop) <= config.BATCH_MAX_DROP_KM,
  );
  if (!close) return null;
  const detour = planRoute(rider, [...current, extra]).km - planRoute(rider, current).km;
  return detour <= config.BATCH_MAX_DETOUR_KM ? Math.max(0, detour) : null;
}

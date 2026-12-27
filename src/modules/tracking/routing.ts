import { haversineKm, type LatLng } from '../../platform/geo.js';

export interface RoutingConfig {
  ROUTING_PROVIDER: 'haversine' | 'osrm';
  OSRM_BASE_URL?: string | undefined;
  ROAD_FACTOR: number;
  DEFAULT_RIDER_SPEED_KMH: number;
}

export interface RouteEstimate {
  distanceKm: number;
  durationSeconds: number;
  source: 'osrm' | 'haversine';
}

/**
 * Computes road distance & travel time via OSRM when configured, falling back to
 * `haversineKm * ROAD_FACTOR` on any error or when `ROUTING_PROVIDER=haversine`.
 */
export async function estimateRoadRoute(
  points: LatLng[],
  speedKmh: number | null,
  config: RoutingConfig,
): Promise<RouteEstimate> {
  if (points.length < 2) {
    return { distanceKm: 0, durationSeconds: 0, source: 'haversine' };
  }

  if (config.ROUTING_PROVIDER === 'osrm' && config.OSRM_BASE_URL) {
    try {
      const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
      const url = `${config.OSRM_BASE_URL.replace(/\/$/, '')}/route/v1/driving/${coords}?overview=false`;
      const res = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (res.ok) {
        const json = (await res.json()) as {
          routes?: { distance?: number; duration?: number }[];
        };
        const route = json.routes?.[0];
        if (typeof route?.distance === 'number' && typeof route.duration === 'number') {
          return {
            distanceKm: Math.round((route.distance / 1000) * 100) / 100,
            durationSeconds: Math.round(route.duration),
            source: 'osrm',
          };
        }
      }
    } catch {
      // Fall back to haversine estimate below.
    }
  }

  let km = 0;
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1]!, points[i]!);
  const roadKm = km * config.ROAD_FACTOR;
  const speed = speedKmh ?? config.DEFAULT_RIDER_SPEED_KMH;
  return {
    distanceKm: Math.round(roadKm * 100) / 100,
    durationSeconds: Math.round((roadKm / speed) * 3600),
    source: 'haversine',
  };
}

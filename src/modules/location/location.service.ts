import type { LatLng } from '../../platform/geo.js';
import type { Logger } from '../../platform/logger.js';
import type { PubSub } from '../../platform/pubsub.js';
import type { Redis } from '../../platform/redis.js';

const GEO_KEY = 'riders:geo';
const LAST_SEEN_KEY = 'riders:last_seen';
const motionKey = (riderId: string) => `rider:${riderId}:motion`;
const channel = (riderId: string) => `rider:${riderId}:location`;
const MOTION_TTL_SECONDS = 3600;

/**
 * Stores the exact position and a smoothed speed. Samples below 3 km/h (waiting) and above
 * 120 km/h (GPS jumps) are left out, so the speed describes how fast the rider rides.
 */
const MOTION_SCRIPT = `
local lat, lng, ts = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local prev = redis.call('HMGET', KEYS[1], 'lat', 'lng', 'ts', 'speed')
local speed = tonumber(prev[4] or '')
if prev[1] then
  local hours = (ts - tonumber(prev[3])) / 3600000
  if hours > 0 then
    local dy = (lat - tonumber(prev[1])) * 111.32
    local dx = (lng - tonumber(prev[2])) * 111.32 * math.cos(math.rad(lat))
    local now = math.sqrt(dx * dx + dy * dy) / hours
    if now >= 3 and now <= 120 then speed = speed and (0.7 * speed + 0.3 * now) or now end
  end
end
redis.call('HSET', KEYS[1], 'lat', ARGV[1], 'lng', ARGV[2], 'ts', ARGV[3])
if speed then redis.call('HSET', KEYS[1], 'speed', tostring(speed)) end
redis.call('EXPIRE', KEYS[1], ARGV[4])
return 1`;

/** Range and removal are one step, so a ping that arrives in between is never lost. */
const SWEEP_SCRIPT = `
local ids = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', '(' .. ARGV[1], 'LIMIT', 0, 1000)
if #ids > 0 then
  redis.call('ZREM', KEYS[1], unpack(ids))
  redis.call('ZREM', KEYS[2], unpack(ids))
end
return ids`;

export interface RiderPosition extends LatLng {
  riderId: string;
  /** Epoch milliseconds of the last ping. */
  at: number;
}

export interface KnownPosition extends RiderPosition {
  speedKmh: number | null;
  online: boolean;
}

export interface NearbyRider extends LatLng {
  riderId: string;
  distanceKm: number;
}

/** Rider positions live only in Redis. A ping never touches Postgres. */
export class LocationService {
  private readonly onlineListeners: ((riderId: string) => Promise<void>)[] = [];

  constructor(
    private readonly redis: Redis,
    private readonly pubsub: PubSub,
    private readonly config: { RIDER_OFFLINE_AFTER_SECONDS: number },
    private readonly logger: Logger,
  ) {}

  /** Called when a rider's first ping after being offline arrives. */
  onOnline(listener: (riderId: string) => Promise<void>): void {
    this.onlineListeners.push(listener);
  }

  async record(riderId: string, at: LatLng): Promise<RiderPosition> {
    const position: RiderPosition = { riderId, lat: at.lat, lng: at.lng, at: Date.now() };
    const results = await this.redis
      .pipeline()
      .geoadd(GEO_KEY, at.lng, at.lat, riderId)
      .zadd(LAST_SEEN_KEY, position.at, riderId)
      .eval(MOTION_SCRIPT, 1, motionKey(riderId), at.lat, at.lng, position.at, MOTION_TTL_SECONDS)
      .publish(channel(riderId), JSON.stringify(position))
      .exec();
    for (const [err] of results ?? []) if (err) throw err;

    const cameOnline = results?.[1]?.[1] === 1;
    if (cameOnline) {
      for (const listener of this.onlineListeners) {
        listener(riderId).catch((err: unknown) =>
          this.logger.error({ err, riderId }, 'online listener failed'),
        );
      }
    }
    return position;
  }

  async goOffline(riderId: string): Promise<void> {
    await this.redis.pipeline().zrem(LAST_SEEN_KEY, riderId).zrem(GEO_KEY, riderId).exec();
  }

  /**
   * Online riders around a point, nearest first. `more` is true when the limit cut the search
   * short, so a longer list may exist.
   */
  async nearby(
    center: LatLng,
    radiusKm: number,
    limit: number,
  ): Promise<{ riders: NearbyRider[]; more: boolean }> {
    const found = (await this.redis.geosearch(
      GEO_KEY,
      'FROMLONLAT',
      center.lng,
      center.lat,
      'BYRADIUS',
      radiusKm,
      'km',
      'ASC',
      'COUNT',
      limit,
      'WITHDIST',
      'WITHCOORD',
    )) as [string, string, [string, string]][];
    if (found.length === 0) return { riders: [], more: false };
    const seen = await this.redis.zmscore(LAST_SEEN_KEY, ...found.map(([id]) => id));
    const cutoff = this.cutoff();
    const riders = found.flatMap(([riderId, distance, [lng, lat]], i) =>
      Number(seen[i] ?? 0) >= cutoff
        ? [{ riderId, distanceKm: Number(distance), lat: Number(lat), lng: Number(lng) }]
        : [],
    );
    return { riders, more: found.length === limit };
  }

  /** The last known position, even when the rider has gone quiet. Check `online` before trusting it. */
  async get(riderId: string): Promise<KnownPosition | null> {
    return (await this.getMany([riderId])).get(riderId) ?? null;
  }

  async getMany(riderIds: string[]): Promise<Map<string, KnownPosition>> {
    const pipeline = this.redis.pipeline();
    for (const id of riderIds) pipeline.hmget(motionKey(id), 'lat', 'lng', 'ts', 'speed');
    const results = (await pipeline.exec()) ?? [];
    const found = new Map<string, KnownPosition>();
    results.forEach(([err, value], i) => {
      if (err) throw err;
      const [lat, lng, ts, speed] = value as (string | null)[];
      if (!lat || !lng || !ts) return;
      const riderId = riderIds[i]!;
      const at = Number(ts);
      found.set(riderId, {
        riderId,
        lat: Number(lat),
        lng: Number(lng),
        at,
        speedKmh: speed ? Number(speed) : null,
        online: at >= this.cutoff(),
      });
    });
    return found;
  }

  /** Ids of every rider seen inside the offline window. */
  async onlineIds(): Promise<string[]> {
    return this.redis.zrangebyscore(LAST_SEEN_KEY, this.cutoff(), '+inf');
  }

  /** Removes riders that have been silent for too long. Returns their ids. */
  async sweepOffline(): Promise<string[]> {
    const ids = await this.redis.eval(SWEEP_SCRIPT, 2, LAST_SEEN_KEY, GEO_KEY, this.cutoff());
    return ids as string[];
  }

  subscribe(riderId: string, listener: (position: RiderPosition) => void): Promise<() => void> {
    return this.pubsub.subscribe(channel(riderId), (m) => listener(m as RiderPosition));
  }

  private cutoff(): number {
    return Date.now() - this.config.RIDER_OFFLINE_AFTER_SECONDS * 1000;
  }
}

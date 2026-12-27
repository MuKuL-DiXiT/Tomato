import { haversineKm, type LatLng } from '../../platform/geo.js';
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

/** Rider positions live in Redis (or in-memory fallback when Redis is omitted). */
export class LocationService {
  private readonly onlineListeners: ((riderId: string) => Promise<void>)[] = [];
  private readonly memory = new Map<
    string,
    { lat: number; lng: number; at: number; speedKmh: number | null; online: boolean }
  >();

  constructor(
    private readonly redis: Redis | null,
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
    let cameOnline: boolean;

    if (!this.redis) {
      const prev = this.memory.get(riderId);
      let speedKmh = prev?.speedKmh ?? null;
      if (prev) {
        const hours = (position.at - prev.at) / 3_600_000;
        if (hours > 0) {
          const nowSpeed = haversineKm(prev, at) / hours;
          if (nowSpeed >= 3 && nowSpeed <= 120) {
            speedKmh = speedKmh !== null ? 0.7 * speedKmh + 0.3 * nowSpeed : nowSpeed;
          }
        }
      }
      cameOnline = !prev?.online;
      this.memory.set(riderId, {
        lat: at.lat,
        lng: at.lng,
        at: position.at,
        speedKmh,
        online: true,
      });
      await this.pubsub.publish(channel(riderId), position);
    } else {
      const results = await this.redis
        .pipeline()
        .geoadd(GEO_KEY, at.lng, at.lat, riderId)
        .zadd(LAST_SEEN_KEY, position.at, riderId)
        .eval(MOTION_SCRIPT, 1, motionKey(riderId), at.lat, at.lng, position.at, MOTION_TTL_SECONDS)
        .publish(channel(riderId), JSON.stringify(position))
        .exec();
      for (const [err] of results ?? []) if (err) throw err;
      cameOnline = results?.[1]?.[1] === 1;
    }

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
    if (!this.redis) {
      const prev = this.memory.get(riderId);
      if (prev) prev.online = false;
      return;
    }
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
    const cutoff = this.cutoff();
    if (!this.redis) {
      const matches: NearbyRider[] = [];
      for (const [riderId, entry] of this.memory.entries()) {
        if (!entry.online || entry.at < cutoff) continue;
        const distanceKm = haversineKm(center, entry);
        if (distanceKm <= radiusKm) {
          matches.push({ riderId, distanceKm, lat: entry.lat, lng: entry.lng });
        }
      }
      matches.sort((a, b) => a.distanceKm - b.distanceKm);
      return { riders: matches.slice(0, limit), more: matches.length > limit };
    }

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
    const cutoff = this.cutoff();
    if (!this.redis) {
      const found = new Map<string, KnownPosition>();
      for (const riderId of riderIds) {
        const entry = this.memory.get(riderId);
        if (!entry) continue;
        found.set(riderId, {
          riderId,
          lat: entry.lat,
          lng: entry.lng,
          at: entry.at,
          speedKmh: entry.speedKmh,
          online: entry.online && entry.at >= cutoff,
        });
      }
      return found;
    }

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
        online: at >= cutoff,
      });
    });
    return found;
  }

  /** Ids of every rider seen inside the offline window. */
  async onlineIds(): Promise<string[]> {
    const cutoff = this.cutoff();
    if (!this.redis) {
      const ids: string[] = [];
      for (const [riderId, entry] of this.memory.entries()) {
        if (entry.online && entry.at >= cutoff) ids.push(riderId);
      }
      return ids;
    }
    return this.redis.zrangebyscore(LAST_SEEN_KEY, cutoff, '+inf');
  }

  /** Removes riders that have been silent for too long. Returns their ids. */
  async sweepOffline(): Promise<string[]> {
    const cutoff = this.cutoff();
    if (!this.redis) {
      const swept: string[] = [];
      for (const [riderId, entry] of this.memory.entries()) {
        if (entry.online && entry.at < cutoff) {
          entry.online = false;
          swept.push(riderId);
        }
      }
      return swept;
    }
    const ids = await this.redis.eval(SWEEP_SCRIPT, 2, LAST_SEEN_KEY, GEO_KEY, cutoff);
    return ids as string[];
  }

  subscribe(riderId: string, listener: (position: RiderPosition) => void): Promise<() => void> {
    return this.pubsub.subscribe(channel(riderId), (m) => listener(m as RiderPosition));
  }

  private cutoff(): number {
    return Date.now() - this.config.RIDER_OFFLINE_AFTER_SECONDS * 1000;
  }
}

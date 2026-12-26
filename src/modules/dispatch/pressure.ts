import type { LocationService } from '../location/index.js';
import type { OrdersService } from '../orders/index.js';
import type { RidersService } from '../riders/index.js';
import type { DispatchRepository } from './dispatch.repository.js';

export interface PressureReading {
  /** READY orders without a rider and without an open offer. */
  waiting: number;
  /** Unused capacity over all online riders. */
  freeSlots: number;
  /** More orders are waiting than riders can take right now. */
  surge: boolean;
}

const MAX_AGE_MS = 1_000;

/**
 * Compares demand with supply. Every process works it out from shared data and reuses the result
 * for a second, so there is no surge flag that could get stuck.
 */
export class Pressure {
  private cached: { at: number; reading: Promise<PressureReading> } | null = null;

  constructor(
    private readonly repo: DispatchRepository,
    private readonly orders: OrdersService,
    private readonly riders: RidersService,
    private readonly location: LocationService,
  ) {}

  current(): Promise<PressureReading> {
    const now = Date.now();
    if (!this.cached || now - this.cached.at > MAX_AGE_MS) {
      const reading = this.measure();
      this.cached = { at: now, reading };
      reading.catch(() => (this.cached = null));
    }
    return this.cached.reading;
  }

  async measure(): Promise<PressureReading> {
    const [unassigned, offered, freeSlots] = await Promise.all([
      this.orders.countWaiting(),
      this.repo.countLive(),
      this.freeSlots(),
    ]);
    const waiting = Math.max(0, unassigned - offered);
    return { waiting, freeSlots, surge: waiting > freeSlots };
  }

  async freeSlots(): Promise<number> {
    const free = await this.riders.withFreeCapacity(await this.location.onlineIds());
    return free.reduce((sum, r) => sum + r.capacity - r.load, 0);
  }
}

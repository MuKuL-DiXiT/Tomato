import type { Logger } from '../../platform/logger.js';
import type { Metrics } from '../../platform/metrics.js';
import type { LocationService, NearbyRider } from '../location/index.js';
import type { Order, OrdersService } from '../orders/index.js';
import type { Rider, RidersService } from '../riders/index.js';
import { batchDetourKm, type BatchConfig } from './batching.js';
import type { DispatchJobs } from './dispatch.queue.js';
import type { DispatchRepository, StateRow } from './dispatch.repository.js';
import type { SearchOutcome } from './dispatch.tables.js';
import { toRouteJob } from './dispatch.service.js';
import type { Candidate, OffersService } from './offers.service.js';
import type { Pressure } from './pressure.js';
import type { RouteJob } from './routing.js';

export interface DispatchConfig extends BatchConfig {
  DISPATCH_RADIUS_KM: number;
  DISPATCH_MAX_RADIUS_KM: number;
  DISPATCH_ROUND_COOLDOWN_SECONDS: number;
  DISPATCH_RETRY_BASE_MS: number;
  DISPATCH_RETRY_MAX_MS: number;
  SURGE_RADIUS_MULTIPLIER: number;
}

export type SearchResult = SearchOutcome | 'NOT_WAITING' | 'HAS_OFFER';

const WAITING_BATCH = 500;
/** A retry this far overdue was lost, so the sweeper starts a new one. */
const SWEEP_GRACE_MS = 2_000;

/**
 * Finds riders for READY orders. It only decides whom to ask and when to try again; everything
 * that must be correct happens in OffersService. Any method may run twice or in parallel.
 */
export class Dispatcher {
  constructor(
    private readonly repo: DispatchRepository,
    private readonly offers: OffersService,
    private readonly orders: OrdersService,
    private readonly riders: RidersService,
    private readonly location: LocationService,
    private readonly pressure: Pressure,
    private readonly jobs: DispatchJobs,
    private readonly metrics: Metrics,
    private readonly config: DispatchConfig,
    private readonly logger: Logger,
  ) {}

  /**
   * Job entry point for one order. While others are already waiting in vain, a new order joins
   * the oldest-first drain instead of taking the next free slot for itself.
   */
  async findRider(orderId: string): Promise<SearchResult | 'QUEUED'> {
    if (!(await this.repo.getState(orderId)) && (await this.repo.anyoneStarving())) {
      await this.jobs.capacityFreed();
      return 'QUEUED';
    }
    return this.search(orderId);
  }

  async expireOffer(offerId: string): Promise<void> {
    const { expired, orderId, msLeft } = await this.offers.expire(offerId);
    // Woken early by a clock difference. Ask again when the database agrees it is due.
    if (msLeft !== undefined) await this.jobs.offerExpires(offerId, msLeft + 50);
    if (expired && orderId) {
      await this.search(orderId);
      await this.jobs.capacityFreed();
    }
  }

  /** Offers free slots to waiting orders, oldest first, until the slots run out. */
  async drainWaiting(): Promise<number> {
    const waiting = await this.withoutOffer(await this.orders.listWaiting(WAITING_BATCH));
    if (waiting.length === 0) return 0;
    let slots = await this.pressure.freeSlots();
    let offered = 0;
    for (const order of waiting) {
      if (slots <= 0) break;
      if ((await this.search(order.id)) === 'OFFERED') {
        slots--;
        offered++;
      }
    }
    return offered;
  }

  /** Repairs whatever a crash or a lost job left behind. */
  async sweep(): Promise<void> {
    const offline = await this.location.sweepOffline();
    if (offline.length > 0) this.logger.info({ count: offline.length }, 'riders went offline');

    for (const id of await this.repo.listOverdue(WAITING_BATCH)) await this.expireOffer(id);

    const waiting = await this.withoutOffer(await this.orders.listWaiting(WAITING_BATCH));
    const states = await this.repo.getStates(waiting.map((o) => o.id));
    const now = Date.now();
    for (const order of waiting) {
      const due = states.get(order.id)?.nextAttemptAt ?? order.readyAt;
      if (!due || now - due.getTime() > SWEEP_GRACE_MS) await this.jobs.findRider(order.id);
    }
    const reading = await this.pressure.measure();
    this.metrics.ordersWaiting.set(reading.waiting);
    this.metrics.freeSlots.set(reading.freeSlots);
    this.metrics.surge.set(reading.surge ? 1 : 0);
  }

  /** One attempt to get one order offered to one rider. */
  async search(orderId: string): Promise<SearchResult> {
    const result = await this.attempt(orderId);
    this.metrics.dispatchAttempts.inc({ outcome: result.toLowerCase() });
    return result;
  }

  private async attempt(orderId: string): Promise<SearchResult> {
    const order = await this.orders.get(orderId);
    if (order.status !== 'READY' || order.riderId) return 'NOT_WAITING';

    const pending = await this.repo.findPendingForOrder(orderId);
    if (pending && !pending.overdue) return 'HAS_OFFER';
    if (pending) await this.offers.expire(pending.id);

    let state = await this.repo.getState(orderId);
    const retryIsDue = !state?.nextAttemptAt || state.nextAttemptAt.getTime() <= Date.now();
    if (state?.outcome === 'ROUND_EXHAUSTED' && retryIsDue) {
      state = { ...state, round: state.round + 1, misses: 0 };
    }
    const round = state?.round ?? 1;
    const misses = state?.misses ?? 0;

    const asked = await this.repo.ridersAskedInRound(orderId, round);
    let contention = false;
    for await (const candidate of this.candidates(order, asked, misses)) {
      const result = await this.offers.create(orderId, candidate, round);
      if (result.kind === 'offered') {
        await this.save({ orderId, round, misses: 0, outcome: 'OFFERED', nextAttemptAt: null });
        return 'OFFERED';
      }
      if (result.kind === 'order_unavailable') return 'HAS_OFFER';
      contention = true;
    }

    const outcome = contention ? 'CONTENTION' : asked.size > 0 ? 'ROUND_EXHAUSTED' : 'NO_RIDER';
    // A wake that found nobody must not push back a retry that is already on its way.
    if (state && !retryIsDue && state.outcome === outcome) return outcome;
    const delayMs = this.retryDelay(outcome, misses);
    await this.save({
      orderId,
      round,
      misses: outcome === 'CONTENTION' ? misses : misses + 1,
      outcome,
      nextAttemptAt: new Date(Date.now() + delayMs),
    });
    await this.jobs.findRider(orderId, delayMs);
    return outcome;
  }

  private retryDelay(outcome: SearchOutcome, misses: number): number {
    if (outcome === 'CONTENTION') return 50 + Math.random() * 200;
    if (outcome === 'ROUND_EXHAUSTED') return this.config.DISPATCH_ROUND_COOLDOWN_SECONDS * 1000;
    const { DISPATCH_RETRY_BASE_MS: base, DISPATCH_RETRY_MAX_MS: max } = this.config;
    return Math.min(max, base * 2 ** Math.min(misses, 20));
  }

  /** The search widens each time it comes back empty, so a remote order is not stuck forever. */
  private radiusKm(misses: number, surge: boolean): number {
    const { DISPATCH_MAX_RADIUS_KM: max, SURGE_RADIUS_MULTIPLIER: wider } = this.config;
    const base = this.config.DISPATCH_RADIUS_KM * (surge ? wider : 1);
    return Math.max(base, Math.min(max, base * 2 ** Math.min(misses, 20)));
  }

  /**
   * Riders to ask, best first. Normally that is the nearest idle rider, then riders who can add
   * this order to a trip they have not started. In a surge batching goes first, which keeps idle
   * riders for orders that cannot share a trip.
   */
  private async *candidates(
    order: Order,
    asked: Set<string>,
    misses: number,
  ): AsyncGenerator<Candidate> {
    const { surge } = await this.pressure.current();
    // Once somebody has said no, ask everyone in reach before the round counts as exhausted.
    const radius =
      asked.size > 0 ? this.config.DISPATCH_MAX_RADIUS_KM : this.radiusKm(misses, surge);
    const seen = new Set(asked);
    const batchable: (Candidate & { detourKm: number })[] = [];
    // Start small: usually one of the closest riders is free. Look further only if none is.
    for (let limit = 50; ; limit *= 4) {
      const nearby = await this.location.nearby(order.pickup, radius, limit);
      const fresh = nearby.riders.filter((r) => !seen.has(r.riderId));
      fresh.forEach((r) => seen.add(r.riderId));
      const loads = new Map(
        (await this.riders.withFreeCapacity(fresh.map((r) => r.riderId))).map((r) => [r.id, r]),
      );
      const free = fresh.filter((r) => loads.has(r.riderId));
      batchable.push(...(await this.batchable(order, free, loads)));
      batchable.sort((a, b) => a.detourKm - b.detourKm);
      if (surge) yield* batchable.splice(0);
      for (const r of free) {
        if (loads.get(r.riderId)!.load === 0) {
          yield { riderId: r.riderId, load: 0, distanceKm: r.distanceKm };
        }
      }
      if (!nearby.more || limit > 10_000) break;
    }
    yield* batchable;
  }

  /** The riders among `near` whose unstarted trip this order fits into. */
  private async batchable(order: Order, near: NearbyRider[], riders: Map<string, Rider>) {
    const busy = near.filter((r) => riders.get(r.riderId)!.load > 0);
    if (busy.length === 0 || !this.config.BATCH_ENABLED) return [];
    const ids = busy.map((r) => r.riderId);
    const [active, pending] = await Promise.all([
      this.orders.activeForRiders(ids),
      this.repo.listPendingForRiders(ids),
    ]);
    const offered = new Map(
      (await this.orders.getMany(pending.map((o) => o.orderId))).map((o) => [o.id, o]),
    );
    const jobs = new Map<string, RouteJob[]>(ids.map((id) => [id, []]));
    for (const o of active) jobs.get(o.riderId!)?.push(toRouteJob(o));
    for (const o of pending) jobs.get(o.riderId)?.push(toRouteJob(offered.get(o.orderId)!));

    return busy.flatMap((r) => {
      const current = jobs.get(r.riderId)!;
      const { load } = riders.get(r.riderId)!;
      // The rider changed between the two reads, so the plan would be based on a guess.
      if (current.length !== load) return [];
      const detourKm = batchDetourKm(r, current, toRouteJob(order), this.config);
      return detourKm === null
        ? []
        : [{ riderId: r.riderId, load, distanceKm: r.distanceKm, detourKm }];
    });
  }

  private async withoutOffer(list: Order[]): Promise<Order[]> {
    const live = await this.repo.withLiveOffer(list.map((o) => o.id));
    return list.filter((o) => !live.has(o.id));
  }

  private save(state: Omit<StateRow, 'updatedAt'>): Promise<void> {
    return this.repo.saveState(state);
  }
}

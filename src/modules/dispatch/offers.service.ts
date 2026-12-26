import { randomUUID } from 'node:crypto';
import { isUniqueViolation, type Db, type Tx } from '../../platform/db.js';
import { conflict, forbidden, notFound } from '../../platform/errors.js';
import type { Metrics } from '../../platform/metrics.js';
import type { Order, OrderStatus, OrdersService } from '../orders/index.js';
import type { RidersService } from '../riders/index.js';
import type { DispatchRepository, OfferRow } from './dispatch.repository.js';
import type { DispatchJobs } from './dispatch.queue.js';

export interface Candidate {
  riderId: string;
  /** The load the choice was based on. The offer fails if it changed in the meantime. */
  load: number;
  distanceKm: number;
}

export type OfferResult =
  | { kind: 'offered'; offer: OfferRow }
  /** The order is assigned, cancelled, or already waiting on another rider. */
  | { kind: 'order_unavailable' }
  /** The rider is full, or was given something else since we looked. */
  | { kind: 'rider_unavailable' };

/**
 * Every transaction that touches an offer. The rules that keep it correct:
 *  - Lock order is order row, then offer, then rider. Each transaction touches one order and at
 *    most one rider, so they cannot deadlock.
 *  - riders.load moves only next to the conditional UPDATE or INSERT that justifies it.
 *  - The CHECK on load and the partial unique indexes hold even if this code is wrong.
 */
export class OffersService {
  constructor(
    private readonly db: Db,
    private readonly repo: DispatchRepository,
    private readonly orders: OrdersService,
    private readonly riders: RidersService,
    private readonly jobs: DispatchJobs,
    private readonly metrics: Metrics,
    private readonly config: { OFFER_TTL_SECONDS: number },
  ) {}

  async create(orderId: string, candidate: Candidate, round: number): Promise<OfferResult> {
    let result: OfferResult;
    try {
      result = await this.db.transaction(async (tx): Promise<OfferResult> => {
        const order = await this.orders.lock(tx, orderId);
        if (order?.status !== 'READY' || order.riderId) return { kind: 'order_unavailable' };
        if (await this.repo.hasPendingOffer(tx, orderId)) return { kind: 'order_unavailable' };
        if (!(await this.riders.reserveSlot(tx, candidate.riderId, candidate.load))) {
          return { kind: 'rider_unavailable' };
        }
        const offer = await this.repo.insertOffer(
          tx,
          {
            id: randomUUID(),
            orderId,
            riderId: candidate.riderId,
            round,
            distanceM: Math.round(candidate.distanceKm * 1000),
          },
          this.config.OFFER_TTL_SECONDS,
        );
        return { kind: 'offered', offer };
      });
    } catch (err) {
      // The order lock makes this unreachable today; the index is what guarantees it.
      if (isUniqueViolation(err, 'offers_one_pending_per_order')) {
        return { kind: 'order_unavailable' };
      }
      throw err;
    }
    if (result.kind === 'offered') {
      this.metrics.offers.inc({ outcome: 'created' });
      await this.jobs.offerExpires(result.offer.id, this.config.OFFER_TTL_SECONDS * 1000);
    }
    return result;
  }

  async accept(riderId: string, offerId: string): Promise<Order> {
    const offer = await this.getOwn(riderId, offerId);
    const order = await this.db.transaction(async (tx) => {
      await this.orders.lock(tx, offer.orderId);
      if (!(await this.repo.accept(tx, offerId, riderId))) return null;
      const assigned = await this.orders.assignRider(tx, offer.orderId, riderId);
      // Rolls the accept back. The reserved slot simply becomes the assigned order's slot.
      if (!assigned) throw conflict('ORDER_UNAVAILABLE', 'The order is no longer available');
      await this.repo.deleteState(tx, offer.orderId);
      return assigned;
    });
    if (order) {
      this.metrics.offers.inc({ outcome: 'accepted' });
      if (order.readyAt && order.assignedAt) {
        this.metrics.timeToAssign.observe((+order.assignedAt - +order.readyAt) / 1000);
      }
      await this.orders.announce(order, 'assigned');
      return order;
    }
    return this.explainFailedAccept(offerId);
  }

  /** Returns the order when this rider had already accepted, and otherwise throws the reason. */
  private async explainFailedAccept(offerId: string): Promise<Order> {
    const offer = await this.repo.findOffer(offerId);
    switch (offer?.status) {
      case 'ACCEPTED':
        return this.orders.get(offer.orderId);
      case 'PENDING':
      case 'EXPIRED':
        // Too late even if the expiry job has not run; run it now so the next rider is asked.
        if (offer.status === 'PENDING') await this.jobs.offerExpires(offerId, 0);
        throw conflict('OFFER_EXPIRED', 'This offer has expired');
      case 'CANCELLED':
        throw conflict('OFFER_CANCELLED', 'The order was cancelled');
      case 'REJECTED':
        throw conflict('OFFER_REJECTED', 'You already rejected this offer');
      case undefined:
        throw notFound('Offer');
    }
  }

  async reject(riderId: string, offerId: string): Promise<void> {
    const offer = await this.getOwn(riderId, offerId);
    const rejected = await this.db.transaction(async (tx) => {
      await this.orders.lock(tx, offer.orderId);
      if (!(await this.repo.reject(tx, offerId))) return false;
      await this.riders.releaseSlot(tx, riderId);
      return true;
    });
    if (rejected) {
      this.metrics.offers.inc({ outcome: 'rejected' });
      await this.jobs.findRider(offer.orderId);
      await this.jobs.capacityFreed();
      return;
    }
    const current = await this.repo.findOffer(offerId);
    if (current?.status === 'REJECTED') return;
    throw conflict(`OFFER_${current?.status ?? 'GONE'}`, 'This offer can no longer be rejected');
  }

  /**
   * Expires the offer if the database says it is overdue. Safe to call at any time, any number
   * of times. Returns the milliseconds left when it was called too early.
   */
  async expire(offerId: string): Promise<{ expired: boolean; orderId?: string; msLeft?: number }> {
    const offer = await this.repo.findOffer(offerId);
    if (offer?.status !== 'PENDING') return { expired: false };
    if (offer.msLeft > 0) return { expired: false, msLeft: offer.msLeft };
    const expired = await this.db.transaction(async (tx) => {
      await this.orders.lock(tx, offer.orderId);
      if (!(await this.repo.expire(tx, offerId))) return false;
      await this.riders.releaseSlot(tx, offer.riderId);
      return true;
    });
    if (expired) this.metrics.offers.inc({ outcome: 'expired' });
    return { expired, orderId: offer.orderId };
  }

  /**
   * Runs inside the order's own transition, which has already locked and changed the order row
   * exactly once. That is what makes each release here happen exactly once.
   */
  async onOrderTransition(tx: Tx, order: Order, _from: OrderStatus): Promise<void> {
    if (order.status !== 'CANCELLED' && order.status !== 'DELIVERED') return;
    if (order.status === 'CANCELLED') {
      for (const offer of await this.repo.cancelForOrder(tx, order.id)) {
        await this.riders.releaseSlot(tx, offer.riderId);
      }
      await this.repo.deleteState(tx, order.id);
    }
    if (order.riderId) await this.riders.releaseSlot(tx, order.riderId);
  }

  listLive(riderId: string): Promise<OfferRow[]> {
    return this.repo.listLiveForRiders([riderId]);
  }

  private async getOwn(riderId: string, offerId: string): Promise<OfferRow> {
    const offer = await this.repo.findOffer(offerId);
    if (!offer) throw notFound('Offer');
    if (offer.riderId !== riderId) throw forbidden('This offer was made to another rider');
    return offer;
  }
}

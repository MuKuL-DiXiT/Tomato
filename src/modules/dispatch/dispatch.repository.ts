import { and, asc, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Db, Tx } from '../../platform/db.js';
import { dispatchState, offers, type OfferStatus } from './dispatch.tables.js';

export type OfferRow = typeof offers.$inferSelect;
export type StateRow = typeof dispatchState.$inferSelect;

const live = and(eq(offers.status, 'PENDING'), sql`${offers.expiresAt} > now()`);
const overdue = and(eq(offers.status, 'PENDING'), sql`${offers.expiresAt} <= now()`);

export class DispatchRepository {
  constructor(private readonly db: Db) {}

  async insertOffer(
    tx: Tx,
    offer: Pick<OfferRow, 'id' | 'orderId' | 'riderId' | 'round' | 'distanceM'>,
    ttlSeconds: number,
  ): Promise<OfferRow> {
    const [row] = await tx
      .insert(offers)
      .values({ ...offer, expiresAt: sql`now() + make_interval(secs => ${ttlSeconds})` })
      .returning();
    return row!;
  }

  async hasPendingOffer(tx: Tx, orderId: string): Promise<boolean> {
    const rows = await tx
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.orderId, orderId), eq(offers.status, 'PENDING')));
    return rows.length > 0;
  }

  /**
   * Moves one PENDING offer to a final status. A returned row is the proof that this caller, and
   * nobody else, resolved the offer, so only then may the rider's slot be released.
   */
  private async resolve(tx: Tx, to: OfferStatus, where: SQL | undefined): Promise<OfferRow[]> {
    return tx
      .update(offers)
      .set({ status: to, resolvedAt: sql`now()` })
      .where(and(eq(offers.status, 'PENDING'), where))
      .returning();
  }

  async accept(tx: Tx, id: string, riderId: string): Promise<boolean> {
    const rows = await this.resolve(
      tx,
      'ACCEPTED',
      and(eq(offers.id, id), eq(offers.riderId, riderId), live),
    );
    return rows.length === 1;
  }

  async reject(tx: Tx, id: string): Promise<boolean> {
    return (await this.resolve(tx, 'REJECTED', eq(offers.id, id))).length === 1;
  }

  async expire(tx: Tx, id: string): Promise<boolean> {
    return (await this.resolve(tx, 'EXPIRED', and(eq(offers.id, id), overdue))).length === 1;
  }

  async cancelForOrder(tx: Tx, orderId: string): Promise<OfferRow[]> {
    return this.resolve(tx, 'CANCELLED', eq(offers.orderId, orderId));
  }

  /** The offer, with the milliseconds it has left by the database clock. */
  async findOffer(id: string): Promise<(OfferRow & { msLeft: number }) | undefined> {
    const [row] = await this.db
      .select({
        offer: offers,
        msLeft: sql<number>`(extract(epoch FROM ${offers.expiresAt} - now()) * 1000)::float8`,
      })
      .from(offers)
      .where(eq(offers.id, id));
    return row && { ...row.offer, msLeft: row.msLeft };
  }

  async findPendingForOrder(
    orderId: string,
  ): Promise<{ id: string; overdue: boolean } | undefined> {
    const [row] = await this.db
      .select({ id: offers.id, overdue: sql<boolean>`${offers.expiresAt} <= now()` })
      .from(offers)
      .where(and(eq(offers.orderId, orderId), eq(offers.status, 'PENDING')));
    return row;
  }

  async listLiveForRiders(riderIds: string[]): Promise<OfferRow[]> {
    if (riderIds.length === 0) return [];
    return this.db
      .select()
      .from(offers)
      .where(and(inArray(offers.riderId, riderIds), live))
      .orderBy(asc(offers.createdAt));
  }

  /** Unanswered offers of these riders, overdue ones included, because they still hold a slot. */
  async listPendingForRiders(riderIds: string[]): Promise<OfferRow[]> {
    if (riderIds.length === 0) return [];
    return this.db
      .select()
      .from(offers)
      .where(and(inArray(offers.riderId, riderIds), eq(offers.status, 'PENDING')));
  }

  async countLive(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(offers).where(live);
    return row?.n ?? 0;
  }

  async listOverdue(limit: number): Promise<string[]> {
    const rows = await this.db.select({ id: offers.id }).from(offers).where(overdue).limit(limit);
    return rows.map((r) => r.id);
  }

  /** Which of these orders are waiting on a rider's answer right now. */
  async withLiveOffer(orderIds: string[]): Promise<Set<string>> {
    if (orderIds.length === 0) return new Set();
    const rows = await this.db
      .select({ orderId: offers.orderId })
      .from(offers)
      .where(and(inArray(offers.orderId, orderIds), live));
    return new Set(rows.map((r) => r.orderId));
  }

  async ridersAskedInRound(orderId: string, round: number): Promise<Set<string>> {
    const rows = await this.db
      .select({ riderId: offers.riderId })
      .from(offers)
      .where(and(eq(offers.orderId, orderId), eq(offers.round, round)));
    return new Set(rows.map((r) => r.riderId));
  }

  async getState(orderId: string): Promise<StateRow | undefined> {
    const [row] = await this.db
      .select()
      .from(dispatchState)
      .where(eq(dispatchState.orderId, orderId));
    return row;
  }

  async getStates(orderIds: string[]): Promise<Map<string, StateRow>> {
    if (orderIds.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(dispatchState)
      .where(inArray(dispatchState.orderId, orderIds));
    return new Map(rows.map((r) => [r.orderId, r]));
  }

  async saveState(state: Omit<StateRow, 'updatedAt'>): Promise<void> {
    const { orderId, ...fields } = state;
    const set = { ...fields, updatedAt: sql`now()` };
    await this.db
      .insert(dispatchState)
      .values({ orderId, ...set })
      .onConflictDoUpdate({ target: dispatchState.orderId, set });
  }

  async deleteState(tx: Tx, orderId: string): Promise<void> {
    await tx.delete(dispatchState).where(eq(dispatchState.orderId, orderId));
  }

  /** True when some order has already searched and found nobody. */
  async anyoneStarving(): Promise<boolean> {
    const rows = await this.db
      .select({ id: dispatchState.orderId })
      .from(dispatchState)
      .where(eq(dispatchState.outcome, 'NO_RIDER'))
      .limit(1);
    return rows.length > 0;
  }
}

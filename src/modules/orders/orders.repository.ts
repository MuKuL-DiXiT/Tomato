import { and, asc, count, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { Db, Executor, Tx } from '../../platform/db.js';
import { menuItems, orderEvents, orders, restaurants } from './orders.tables.js';
import type { OrderStatus } from './state-machine.js';

export type OrderRow = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderEventRow = typeof orderEvents.$inferSelect;
export type RestaurantRow = typeof restaurants.$inferSelect;
export type MenuItemRow = typeof menuItems.$inferSelect;

const waiting = and(eq(orders.status, 'READY'), isNull(orders.riderId));

const TIMESTAMP_OF = {
  ACCEPTED: 'acceptedAt',
  READY: 'readyAt',
  PICKED_UP: 'pickedUpAt',
  DELIVERED: 'deliveredAt',
  CANCELLED: 'cancelledAt',
} as const;

export class OrdersRepository {
  constructor(private readonly db: Db) {}

  // Restaurants

  async insertRestaurants(
    rows: (typeof restaurants.$inferInsert)[],
    menu: { name: string; price: number }[],
    ex: Executor = this.db,
  ): Promise<void> {
    if (rows.length === 0) return;
    await ex.insert(restaurants).values(rows);
    if (menu.length > 0) {
      await ex
        .insert(menuItems)
        .values(rows.flatMap((r) => menu.map((m) => ({ ...m, restaurantId: r.id }))));
    }
  }

  async listRestaurants(limit: number): Promise<RestaurantRow[]> {
    return this.db.select().from(restaurants).orderBy(asc(restaurants.createdAt)).limit(limit);
  }

  async findRestaurant(id: string): Promise<RestaurantRow | undefined> {
    const [row] = await this.db.select().from(restaurants).where(eq(restaurants.id, id));
    return row;
  }

  async insertMenuItem(
    restaurantId: string,
    item: { name: string; price: number },
  ): Promise<MenuItemRow | undefined> {
    const [row] = await this.db
      .insert(menuItems)
      .values({ restaurantId, name: item.name, price: item.price })
      .onConflictDoNothing({ target: [menuItems.restaurantId, menuItems.name] })
      .returning();
    return row;
  }

  async updateRestaurantVerification(
    id: string,
    patch: {
      verificationStatus: RestaurantRow['verificationStatus'];
      verifiedAt: Date | null;
      rejectionReason: string | null;
    },
  ): Promise<RestaurantRow | undefined> {
    const [row] = await this.db
      .update(restaurants)
      .set(patch)
      .where(eq(restaurants.id, id))
      .returning();
    return row;
  }

  async listMenu(restaurantIds: string[]): Promise<MenuItemRow[]> {
    if (restaurantIds.length === 0) return [];
    return this.db
      .select()
      .from(menuItems)
      .where(inArray(menuItems.restaurantId, restaurantIds))
      .orderBy(asc(menuItems.name));
  }

  // Orders

  /** Returns undefined when this customer already used the idempotency key. */
  async insertOrder(tx: Tx, row: NewOrder): Promise<OrderRow | undefined> {
    const [inserted] = await tx
      .insert(orders)
      .values(row)
      .onConflictDoNothing({ target: [orders.customerId, orders.idempotencyKey] })
      .returning();
    return inserted;
  }

  async findByIdempotencyKey(customerId: string, key: string): Promise<OrderRow | undefined> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.customerId, customerId), eq(orders.idempotencyKey, key)));
    return row;
  }

  async findById(id: string, ex: Executor = this.db): Promise<OrderRow | undefined> {
    const [row] = await ex.select().from(orders).where(eq(orders.id, id));
    return row;
  }

  // NO KEY UPDATE conflicts with every writer but not with foreign key checks on this row.
  async lockById(tx: Tx, id: string): Promise<OrderRow | undefined> {
    const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('no key update');
    return row;
  }

  async list(filter: {
    customerId?: string;
    restaurantId?: string;
    riderId?: string;
    statuses?: OrderStatus[] | undefined;
    limit: number;
  }): Promise<OrderRow[]> {
    const where: (SQL | undefined)[] = [
      filter.customerId ? eq(orders.customerId, filter.customerId) : undefined,
      filter.restaurantId ? eq(orders.restaurantId, filter.restaurantId) : undefined,
      filter.riderId ? eq(orders.riderId, filter.riderId) : undefined,
      filter.statuses ? inArray(orders.status, filter.statuses) : undefined,
    ];
    return this.db
      .select()
      .from(orders)
      .where(and(...where))
      .orderBy(desc(orders.createdAt))
      .limit(filter.limit);
  }

  /** Conditional on the current status, so of two racing transitions only one matches a row. */
  async transition(
    tx: Tx,
    id: string,
    from: OrderStatus,
    to: Exclude<OrderStatus, 'PLACED'>,
    guard: { riderId?: string; mustBePaid?: boolean },
  ): Promise<OrderRow | undefined> {
    const [row] = await tx
      .update(orders)
      .set({
        status: to,
        [TIMESTAMP_OF[to]]: sql`now()`,
        ...(to === 'CANCELLED'
          ? {
              paymentStatus: sql`CASE WHEN ${orders.paymentStatus} = 'PAID' THEN 'REFUND_PENDING' ELSE ${orders.paymentStatus} END`,
            }
          : {}),
      })
      .where(
        and(
          eq(orders.id, id),
          eq(orders.status, from),
          guard.riderId ? eq(orders.riderId, guard.riderId) : undefined,
          guard.mustBePaid ? eq(orders.paymentStatus, 'PAID') : undefined,
        ),
      )
      .returning();
    return row;
  }

  async assignRider(tx: Tx, id: string, riderId: string): Promise<OrderRow | undefined> {
    const [row] = await tx
      .update(orders)
      .set({ riderId, assignedAt: sql`now()` })
      .where(and(eq(orders.id, id), waiting))
      .returning();
    return row;
  }

  async markPaid(tx: Tx, id: string): Promise<OrderRow | undefined> {
    const [row] = await tx
      .update(orders)
      .set({ paymentStatus: 'PAID', paidAt: sql`now()` })
      .where(
        and(eq(orders.id, id), eq(orders.paymentStatus, 'UNPAID'), ne(orders.status, 'CANCELLED')),
      )
      .returning();
    return row;
  }

  async markRefunded(tx: Tx, id: string): Promise<OrderRow | undefined> {
    const [row] = await tx
      .update(orders)
      .set({ paymentStatus: 'REFUNDED', refundedAt: sql`now()` })
      .where(and(eq(orders.id, id), eq(orders.paymentStatus, 'REFUND_PENDING')))
      .returning();
    return row;
  }

  async listPendingRefunds(limit = 100): Promise<OrderRow[]> {
    return this.db
      .select()
      .from(orders)
      .where(eq(orders.paymentStatus, 'REFUND_PENDING'))
      .orderBy(asc(orders.cancelledAt))
      .limit(limit);
  }

  async insertEvent(ex: Executor, event: typeof orderEvents.$inferInsert): Promise<void> {
    await ex.insert(orderEvents).values(event);
  }

  async listEvents(orderId: string): Promise<OrderEventRow[]> {
    return this.db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderId))
      .orderBy(asc(orderEvents.id));
  }

  // Dispatch and tracking reads

  async listWaiting(limit: number): Promise<OrderRow[]> {
    return this.db.select().from(orders).where(waiting).orderBy(asc(orders.readyAt)).limit(limit);
  }

  async countWaiting(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(orders).where(waiting);
    return row?.n ?? 0;
  }

  async listActiveForRiders(riderIds: string[], ex: Executor = this.db): Promise<OrderRow[]> {
    if (riderIds.length === 0) return [];
    return ex
      .select()
      .from(orders)
      .where(and(inArray(orders.riderId, riderIds), inArray(orders.status, ['READY', 'PICKED_UP'])))
      .orderBy(asc(orders.assignedAt));
  }

  async findMany(ids: string[]): Promise<OrderRow[]> {
    if (ids.length === 0) return [];
    return this.db.select().from(orders).where(inArray(orders.id, ids));
  }

  async stats(sinceMinutes: number) {
    const byStatus = await this.db
      .select({ status: orders.status, n: count() })
      .from(orders)
      .where(sql`${orders.createdAt} > now() - make_interval(mins => ${sinceMinutes})`)
      .groupBy(orders.status);
    const seconds = sql`extract(epoch FROM ${orders.assignedAt} - ${orders.readyAt})`;
    const [assign] = await this.db
      .select({
        n: count(),
        p50: sql<number | null>`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${seconds})::float8`,
        p95: sql<number | null>`percentile_cont(0.95) WITHIN GROUP (ORDER BY ${seconds})::float8`,
      })
      .from(orders)
      .where(sql`${orders.assignedAt} > now() - make_interval(mins => ${sinceMinutes})`);
    return { byStatus, assign };
  }
}

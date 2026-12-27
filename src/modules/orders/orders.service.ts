import { randomUUID } from 'node:crypto';
import type { Actor, Role } from '../../platform/actor.js';
import type { Db, Executor, Tx } from '../../platform/db.js';
import { conflict, forbidden, notFound, unprocessable } from '../../platform/errors.js';
import type { LatLng } from '../../platform/geo.js';
import type { Logger } from '../../platform/logger.js';
import {
  OrdersRepository,
  type MenuItemRow,
  type OrderRow,
  type RestaurantRow,
} from './orders.repository.js';
import type {
  CreateOrderBody,
  OrderView,
  RestaurantView,
  TimelineEvent,
} from './orders.schemas.js';
import type { OrderItem, VerificationStatus } from './orders.tables.js';
import { priceOrder } from './pricing.js';
import { requestHash } from './request-hash.js';
import { checkTransition, type OrderStatus, type PaymentStatus } from './state-machine.js';

/** An order as other modules see it. */
export interface Order {
  id: string;
  customerId: string;
  restaurantId: string;
  restaurantName: string;
  riderId: string | null;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  total: number;
  currency: string;
  items: OrderItem[];
  pickup: LatLng;
  drop: LatLng;
  dropAddress: string | null;
  prepMinutes: number;
  createdAt: Date;
  paidAt: Date | null;
  acceptedAt: Date | null;
  readyAt: Date | null;
  assignedAt: Date | null;
  pickedUpAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
}

export type OrderChange = 'created' | 'paid' | 'status' | 'assigned';

/** Runs inside the transition's transaction. Throwing rolls the transition back. */
export type TransitionHook = (tx: Tx, order: Order, from: OrderStatus) => Promise<void>;
/** Runs after commit. Best effort: a failure here is logged and must be recoverable elsewhere. */
export type ChangeListener = (order: Order, change: OrderChange) => Promise<void>;

interface OrdersConfig {
  CURRENCY: string;
  ORDER_ALLOW_CLIENT_PRICES: boolean;
  ORDER_DEFAULT_ITEM_PRICE: number;
  DEFAULT_PREP_MINUTES: number;
}

export class OrdersService {
  private readonly repo: OrdersRepository;
  private readonly hooks: TransitionHook[] = [];
  private readonly listeners: ChangeListener[] = [];

  constructor(
    private readonly db: Db,
    private readonly config: OrdersConfig,
    private readonly customerHome: (customerId: string) => Promise<LatLng | null>,
    private readonly logger: Logger,
  ) {
    this.repo = new OrdersRepository(db);
  }

  onTransition(hook: TransitionHook): void {
    this.hooks.push(hook);
  }

  onChange(listener: ChangeListener): void {
    this.listeners.push(listener);
  }

  /** Tells listeners about a committed change. Callers that commit on our behalf use it too. */
  async announce(order: Order, change: OrderChange): Promise<void> {
    for (const listener of this.listeners) {
      try {
        await listener(order, change);
      } catch (err) {
        this.logger.error({ err, orderId: order.id, change }, 'order change listener failed');
      }
    }
  }

  // Restaurants

  async createRestaurants(
    list: {
      id: string;
      name: string;
      location: LatLng;
      prepMinutes?: number;
      verificationStatus?: VerificationStatus;
      cuisine?: string;
      address?: string;
      fssaiLicense?: string;
      verifiedAt?: Date | null;
    }[],
    menu: { name: string; price: number }[],
    ex?: Executor,
  ): Promise<void> {
    await this.repo.insertRestaurants(
      list.map((r) => ({
        id: r.id,
        name: r.name,
        lat: r.location.lat,
        lng: r.location.lng,
        prepMinutes: r.prepMinutes ?? this.config.DEFAULT_PREP_MINUTES,
        verificationStatus: r.verificationStatus ?? 'PENDING',
        cuisine: r.cuisine ?? 'Multi-Cuisine',
        address: r.address ?? null,
        fssaiLicense: r.fssaiLicense ?? null,
        verifiedAt: r.verifiedAt ?? null,
      })),
      menu,
      ex,
    );
  }

  async listRestaurants(): Promise<RestaurantView[]> {
    const rows = await this.repo.listRestaurants(100);
    const menu = await this.repo.listMenu(rows.map((r) => r.id));
    return rows.map((r) => toRestaurantView(r, menu));
  }

  async getRestaurant(id: string): Promise<RestaurantView> {
    const row = await this.repo.findRestaurant(id);
    if (!row) throw notFound('Restaurant');
    const menu = await this.repo.listMenu([id]);
    return toRestaurantView(row, menu);
  }

  async addMenuItem(
    actor: Actor,
    item: { name: string; price: number },
  ): Promise<{ id: string; name: string; price: number }> {
    const restaurant = await this.repo.findRestaurant(actor.id);
    if (!restaurant) throw notFound('Restaurant');
    const inserted = await this.repo.insertMenuItem(actor.id, item);
    if (!inserted) throw conflict(`"${item.name}" is already on the menu`, 'DUPLICATE_MENU_ITEM');
    return { id: inserted.id, name: inserted.name, price: inserted.price };
  }

  async verifyRestaurant(
    id: string,
    status: 'VERIFIED' | 'REJECTED',
    reason?: string,
  ): Promise<RestaurantView> {
    if (status === 'REJECTED' && !reason?.trim()) {
      throw unprocessable('Provide a reason when rejecting a restaurant', 'REASON_REQUIRED');
    }
    const updated = await this.repo.updateRestaurantVerification(id, {
      verificationStatus: status,
      verifiedAt: status === 'VERIFIED' ? new Date() : null,
      rejectionReason: status === 'REJECTED' ? (reason?.trim() ?? null) : null,
    });
    if (!updated) throw notFound('Restaurant');
    const menu = await this.repo.listMenu([id]);
    return toRestaurantView(updated, menu);
  }

  // Creation

  async create(
    actor: Actor,
    idempotencyKey: string,
    body: CreateOrderBody,
  ): Promise<{ order: OrderView; replayed: boolean }> {
    const hash = requestHash(body);
    const earlier = await this.repo.findByIdempotencyKey(actor.id, idempotencyKey);
    if (earlier) return replay(earlier, hash);

    const restaurant = await this.repo.findRestaurant(body.restaurant_id);
    if (!restaurant) throw notFound('Restaurant');
    const { items, total } = priceOrder(
      body.items,
      body.total,
      await this.repo.listMenu([restaurant.id]),
      {
        allowClientPrices: this.config.ORDER_ALLOW_CLIENT_PRICES,
        defaultItemPrice: this.config.ORDER_DEFAULT_ITEM_PRICE,
      },
    );
    const pickup = { lat: restaurant.lat, lng: restaurant.lng };
    const order: Order = {
      id: randomUUID(),
      customerId: actor.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      riderId: null,
      status: 'PLACED',
      paymentStatus: 'UNPAID',
      total,
      currency: this.config.CURRENCY,
      items,
      pickup,
      drop: body.drop ?? (await this.customerHome(actor.id)) ?? pickup,
      dropAddress: body.drop_address ?? null,
      prepMinutes: restaurant.prepMinutes,
      createdAt: new Date(),
      paidAt: null,
      acceptedAt: null,
      readyAt: null,
      assignedAt: null,
      pickedUpAt: null,
      deliveredAt: null,
      cancelledAt: null,
    };
    const view = toView(order);
    const inserted = await this.db.transaction(async (tx) => {
      const row = await this.repo.insertOrder(tx, {
        ...order,
        pickupLat: order.pickup.lat,
        pickupLng: order.pickup.lng,
        dropLat: order.drop.lat,
        dropLng: order.drop.lng,
        idempotencyKey,
        requestHash: hash,
        creationResponse: view,
      });
      if (!row) return false;
      await this.repo.insertEvent(tx, {
        orderId: order.id,
        type: 'created',
        toStatus: 'PLACED',
        actorRole: actor.role,
        actorId: actor.id,
      });
      return true;
    });
    if (!inserted) {
      // A parallel request with the same key won. ON CONFLICT waited for it to commit.
      const winner = await this.repo.findByIdempotencyKey(actor.id, idempotencyKey);
      if (!winner) throw conflict('IDEMPOTENCY_CONFLICT', 'Retry this request');
      return replay(winner, hash);
    }
    await this.announce(order, 'created');
    return { order: view, replayed: false };
  }

  // Reads

  /** Loads an order and checks that the actor is a party to it. */
  async getFor(actor: Actor, id: string): Promise<Order> {
    const order = await this.get(id);
    if (!isParty(actor, order)) throw forbidden('This order belongs to someone else');
    return order;
  }

  async get(id: string): Promise<Order> {
    const row = await this.repo.findById(id);
    if (!row) throw notFound('Order');
    return toOrder(row);
  }

  async getMany(ids: string[]): Promise<Order[]> {
    return (await this.repo.findMany(ids)).map(toOrder);
  }

  async listFor(
    actor: Actor,
    filter: { statuses?: OrderStatus[] | undefined; limit: number },
  ): Promise<Order[]> {
    const scope: Record<Role, object> = {
      customer: { customerId: actor.id },
      restaurant: { restaurantId: actor.id },
      rider: { riderId: actor.id },
      admin: {},
    };
    return (await this.repo.list({ ...scope[actor.role], ...filter })).map(toOrder);
  }

  async timeline(orderId: string): Promise<TimelineEvent[]> {
    return (await this.repo.listEvents(orderId)).map((e) => ({
      type: e.type,
      from_status: e.fromStatus,
      to_status: e.toStatus,
      actor_role: e.actorRole,
      at: e.createdAt.toISOString(),
    }));
  }

  // State machine

  async transition(actor: Actor, id: string, to: OrderStatus): Promise<Order> {
    // A lost race re-reads and judges the new state. Statuses only move forward, so this ends.
    for (let attempt = 0; attempt < 5; attempt++) {
      const current = await this.getFor(actor, id);
      const from = current.status;
      const check = checkTransition(from, to, actor.role);
      if (check === 'illegal' || to === 'PLACED') {
        throw conflict('INVALID_TRANSITION', `An order cannot go from ${from} to ${to}`, {
          from,
          to,
        });
      }
      if (check === 'forbidden') throw forbidden(`Role ${actor.role} cannot set status ${to}`);
      const mustBePaid = to === 'ACCEPTED';
      if (mustBePaid && current.paymentStatus !== 'PAID') {
        throw conflict('ORDER_NOT_PAID', 'The order must be paid before it can be accepted');
      }
      const updated = await this.db.transaction(async (tx) => {
        const row = await this.repo.transition(tx, id, from, to, {
          mustBePaid,
          ...(actor.role === 'rider' ? { riderId: actor.id } : {}),
        });
        if (!row) return undefined;
        const order = toOrder(row);
        await this.repo.insertEvent(tx, {
          orderId: id,
          type: 'status',
          fromStatus: from,
          toStatus: to,
          actorRole: actor.role,
          actorId: actor.id,
        });
        for (const hook of this.hooks) await hook(tx, order, from);
        return order;
      });
      if (updated) {
        await this.announce(updated, 'status');
        return updated;
      }
    }
    throw conflict('CONCURRENT_UPDATE', 'The order is changing too fast, try again');
  }

  // Used by payments, inside its transaction

  /**
   * Marks the order paid. Returns null when it already was. The caller announces 'paid' after
   * its own commit.
   */
  async markPaid(tx: Tx, id: string, amount: number, eventId: string): Promise<Order | null> {
    const row = await this.repo.lockById(tx, id);
    if (!row) throw notFound('Order');
    if (amount !== row.total) {
      throw unprocessable('AMOUNT_MISMATCH', 'The amount does not equal the order total', {
        expected: row.total,
        received: amount,
      });
    }
    if (row.status === 'CANCELLED') {
      throw conflict('ORDER_CANCELLED', 'The order was cancelled before this payment arrived');
    }
    const paid = await this.repo.markPaid(tx, id);
    if (!paid) return null;
    await this.repo.insertEvent(tx, {
      orderId: id,
      type: 'paid',
      actorRole: 'system',
      data: { event_id: eventId },
    });
    return toOrder(paid);
  }

  async markRefunded(tx: Tx, id: string, eventId: string): Promise<Order | null> {
    const row = await this.repo.lockById(tx, id);
    if (!row) throw notFound('Order');
    const refunded = await this.repo.markRefunded(tx, id);
    if (!refunded) return null;
    await this.repo.insertEvent(tx, {
      orderId: id,
      type: 'refunded',
      actorRole: 'system',
      data: { event_id: eventId },
    });
    return toOrder(refunded);
  }

  async listPendingRefunds(limit = 100): Promise<Order[]> {
    return (await this.repo.listPendingRefunds(limit)).map(toOrder);
  }

  // Used by dispatch, inside its transactions

  /**
   * Locks the order row. Every dispatch transaction takes this lock first, so all work on one
   * order runs one at a time and lock order is always order -> offer -> rider.
   */
  async lock(tx: Tx, id: string): Promise<Order | null> {
    const row = await this.repo.lockById(tx, id);
    return row ? toOrder(row) : null;
  }

  /** Assigns only while the order is READY without a rider. Null means it no longer is. */
  async assignRider(tx: Tx, id: string, riderId: string): Promise<Order | null> {
    const row = await this.repo.assignRider(tx, id, riderId);
    if (!row) return null;
    await this.repo.insertEvent(tx, {
      orderId: id,
      type: 'assigned',
      actorRole: 'rider',
      actorId: riderId,
    });
    return toOrder(row);
  }

  /** READY orders without a rider, oldest first. */
  async listWaiting(limit: number): Promise<Order[]> {
    return (await this.repo.listWaiting(limit)).map(toOrder);
  }

  countWaiting(): Promise<number> {
    return this.repo.countWaiting();
  }

  /** Orders assigned to these riders that are not delivered yet. */
  async activeForRiders(riderIds: string[]): Promise<Order[]> {
    return (await this.repo.listActiveForRiders(riderIds)).map(toOrder);
  }

  async stats(sinceMinutes: number) {
    const { byStatus, assign } = await this.repo.stats(sinceMinutes);
    return {
      window_minutes: sinceMinutes,
      orders_by_status: Object.fromEntries(byStatus.map((r) => [r.status, r.n])),
      assigned: assign?.n ?? 0,
      time_to_assign_p50_seconds: assign?.p50 ?? null,
      time_to_assign_p95_seconds: assign?.p95 ?? null,
    };
  }
}

function replay(row: OrderRow, hash: string): { order: OrderView; replayed: boolean } {
  if (row.requestHash !== hash) {
    throw unprocessable(
      'IDEMPOTENCY_KEY_REUSED',
      'This Idempotency-Key was already used with a different body',
    );
  }
  return { order: row.creationResponse as OrderView, replayed: true };
}

export function isParty(actor: Actor, order: Order): boolean {
  switch (actor.role) {
    case 'admin':
      return true;
    case 'customer':
      return order.customerId === actor.id;
    case 'restaurant':
      return order.restaurantId === actor.id;
    case 'rider':
      return order.riderId === actor.id;
  }
}

function toOrder(row: OrderRow): Order {
  const { pickupLat, pickupLng, dropLat, dropLng, ...rest } = row;
  return {
    id: rest.id,
    customerId: rest.customerId,
    restaurantId: rest.restaurantId,
    restaurantName: rest.restaurantName,
    riderId: rest.riderId,
    status: rest.status,
    paymentStatus: rest.paymentStatus,
    total: rest.total,
    currency: rest.currency,
    items: rest.items,
    pickup: { lat: pickupLat, lng: pickupLng },
    drop: { lat: dropLat, lng: dropLng },
    dropAddress: rest.dropAddress,
    prepMinutes: rest.prepMinutes,
    createdAt: rest.createdAt,
    paidAt: rest.paidAt,
    acceptedAt: rest.acceptedAt,
    readyAt: rest.readyAt,
    assignedAt: rest.assignedAt,
    pickedUpAt: rest.pickedUpAt,
    deliveredAt: rest.deliveredAt,
    cancelledAt: rest.cancelledAt,
  };
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** The public JSON shape of an order. */
export function toView(o: Order): OrderView {
  return {
    id: o.id,
    status: o.status,
    total: o.total,
    currency: o.currency,
    payment_status: o.paymentStatus,
    customer_id: o.customerId,
    restaurant_id: o.restaurantId,
    restaurant_name: o.restaurantName,
    rider_id: o.riderId,
    items: o.items,
    pickup: o.pickup,
    drop: o.drop,
    drop_address: o.dropAddress,
    prep_minutes: o.prepMinutes,
    created_at: o.createdAt.toISOString(),
    paid_at: iso(o.paidAt),
    accepted_at: iso(o.acceptedAt),
    ready_at: iso(o.readyAt),
    assigned_at: iso(o.assignedAt),
    picked_up_at: iso(o.pickedUpAt),
    delivered_at: iso(o.deliveredAt),
    cancelled_at: iso(o.cancelledAt),
  };
}

function toRestaurantView(r: RestaurantRow, menu: MenuItemRow[]): RestaurantView {
  return {
    id: r.id,
    name: r.name,
    location: { lat: r.lat, lng: r.lng },
    prep_minutes: r.prepMinutes,
    verification_status: r.verificationStatus,
    cuisine: r.cuisine,
    address: r.address,
    fssai_license: r.fssaiLicense,
    verified_at: r.verifiedAt ? r.verifiedAt.toISOString() : null,
    rejection_reason: r.rejectionReason,
    menu: menu
      .filter((m) => m.restaurantId === r.id)
      .map((m) => ({ id: m.id, name: m.name, price: m.price })),
  };
}

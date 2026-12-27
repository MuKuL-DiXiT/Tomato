import {
  bigint,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Role } from '../../platform/actor.js';
import type { OrderStatus, PaymentStatus } from './state-machine.js';

const at = (name: string) => timestamp(name, { withTimezone: true });

export interface OrderItem {
  name: string;
  quantity: number;
  unit_price: number;
}

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export const restaurants = pgTable('restaurants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  prepMinutes: integer('prep_minutes').notNull(),
  verificationStatus: text('verification_status')
    .$type<VerificationStatus>()
    .notNull()
    .default('PENDING'),
  cuisine: text('cuisine').notNull().default('Multi-Cuisine'),
  address: text('address'),
  fssaiLicense: text('fssai_license'),
  verifiedAt: at('verified_at'),
  rejectionReason: text('rejection_reason'),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const menuItems = pgTable('menu_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  restaurantId: uuid('restaurant_id').notNull(),
  name: text('name').notNull(),
  price: integer('price').notNull(),
});

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey(),
  customerId: uuid('customer_id').notNull(),
  restaurantId: uuid('restaurant_id').notNull(),
  riderId: uuid('rider_id'),
  status: text('status').$type<OrderStatus>().notNull().default('PLACED'),
  paymentStatus: text('payment_status').$type<PaymentStatus>().notNull().default('UNPAID'),
  total: integer('total').notNull(),
  currency: text('currency').notNull(),
  items: jsonb('items').$type<OrderItem[]>().notNull(),
  restaurantName: text('restaurant_name').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  dropLat: doublePrecision('drop_lat').notNull(),
  dropLng: doublePrecision('drop_lng').notNull(),
  dropAddress: text('drop_address'),
  prepMinutes: integer('prep_minutes').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  creationResponse: jsonb('creation_response').notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
  paidAt: at('paid_at'),
  acceptedAt: at('accepted_at'),
  readyAt: at('ready_at'),
  assignedAt: at('assigned_at'),
  pickedUpAt: at('picked_up_at'),
  deliveredAt: at('delivered_at'),
  cancelledAt: at('cancelled_at'),
  refundedAt: at('refunded_at'),
});

export const orderEvents = pgTable('order_events', {
  id: bigint('id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
  orderId: uuid('order_id').notNull(),
  type: text('type').notNull(),
  fromStatus: text('from_status').$type<OrderStatus>(),
  toStatus: text('to_status').$type<OrderStatus>(),
  actorRole: text('actor_role').$type<Role | 'system'>().notNull(),
  actorId: uuid('actor_id'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: at('created_at').notNull().defaultNow(),
});

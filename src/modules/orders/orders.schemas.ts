import { z } from 'zod';
import { isoDate, latLng, latLngOut, uuid, withAliases } from '../../platform/schemas.js';
import { ORDER_STATUSES, PAYMENT_STATUSES } from './state-machine.js';

const item = withAliases(
  {
    menu_item_id: ['item_id', 'id'],
    name: ['title'],
    quantity: ['qty'],
    price: ['unit_price', 'amount'],
  },
  z.looseObject({
    menu_item_id: z.string().max(100).optional(),
    name: z.string().max(200).optional(),
    quantity: z.number().int().min(1).max(1000).default(1),
    price: z.number().int().min(0).max(100_000_000).optional(),
  }),
);

/** Lenient: only restaurant_id is required. Unknown fields are ignored but part of the request hash. */
export const createOrderBody = withAliases(
  {
    restaurant_id: ['restaurantId'],
    drop: ['dropoff', 'drop_location', 'delivery_location', 'delivery', 'destination', 'location'],
    drop_address: ['address', 'delivery_address'],
    total: ['amount'],
  },
  z.looseObject({
    restaurant_id: uuid,
    items: z.array(item).max(100).default([]),
    total: z.number().int().min(0).max(2_000_000_000).optional(),
    drop: latLng.optional(),
    drop_address: z.string().max(500).optional(),
  }),
);
export type CreateOrderBody = z.output<typeof createOrderBody>;

export const createOrderHeaders = z.object({
  'idempotency-key': z.string().trim().min(1).max(200),
});

export const statusBody = withAliases(
  { status: ['to', 'new_status'] },
  z.object({
    status: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
      z.enum(ORDER_STATUSES),
    ),
  }),
);

export const orderOut = z
  .object({
    id: z.string(),
    status: z.enum(ORDER_STATUSES),
    total: z.number().int().meta({ description: 'Minor units, for example paise' }),
    currency: z.string(),
    payment_status: z.enum(PAYMENT_STATUSES),
    customer_id: z.string(),
    restaurant_id: z.string(),
    restaurant_name: z.string(),
    rider_id: z.string().nullable(),
    items: z.array(
      z.object({ name: z.string(), quantity: z.number().int(), unit_price: z.number().int() }),
    ),
    pickup: latLngOut,
    drop: latLngOut,
    drop_address: z.string().nullable(),
    prep_minutes: z.number().int(),
    created_at: isoDate,
    paid_at: isoDate.nullable(),
    accepted_at: isoDate.nullable(),
    ready_at: isoDate.nullable(),
    assigned_at: isoDate.nullable(),
    picked_up_at: isoDate.nullable(),
    delivered_at: isoDate.nullable(),
    cancelled_at: isoDate.nullable(),
  })
  .meta({ id: 'Order' });
export type OrderView = z.infer<typeof orderOut>;

export const listQuery = z.object({
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((s) => s.trim().toUpperCase()) : undefined))
    .pipe(z.array(z.enum(ORDER_STATUSES)).optional()),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const orderList = z.object({ orders: z.array(orderOut) });

export const timelineOut = z.object({
  events: z.array(
    z.object({
      type: z.string(),
      from_status: z.string().nullable(),
      to_status: z.string().nullable(),
      actor_role: z.string(),
      at: isoDate,
    }),
  ),
});
export type TimelineEvent = z.infer<typeof timelineOut>['events'][number];

export const VERIFICATION_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;

export const restaurantOut = z.object({
  id: z.string(),
  name: z.string(),
  location: latLngOut,
  prep_minutes: z.number().int(),
  verification_status: z.enum(VERIFICATION_STATUSES),
  cuisine: z.string(),
  address: z.string().nullable(),
  fssai_license: z.string().nullable(),
  verified_at: isoDate.nullable(),
  rejection_reason: z.string().nullable(),
  menu: z.array(z.object({ id: z.string(), name: z.string(), price: z.number().int() })),
});
export type RestaurantView = z.infer<typeof restaurantOut>;

export const registerRestaurantBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
  cuisine: z.string().trim().min(2).max(80).default('Multi-Cuisine'),
  address: z.string().trim().max(300).optional(),
  fssai_license: z.string().trim().min(5).max(40),
  prep_minutes: z.coerce.number().int().min(1).max(120).default(12),
  location: latLng,
  menu: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        price: z.coerce.number().int().min(100).max(10_000_000),
      }),
    )
    .min(1)
    .max(50),
});
export type RegisterRestaurantBody = z.infer<typeof registerRestaurantBody>;

export const addMenuItemBody = z.object({
  name: z.string().trim().min(1).max(120),
  price: z.coerce.number().int().min(100).max(10_000_000),
});

export const verifyRestaurantBody = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  reason: z.string().trim().max(300).optional(),
});

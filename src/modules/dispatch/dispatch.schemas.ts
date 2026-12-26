import { z } from 'zod';
import { isoDate, latLngOut } from '../../platform/schemas.js';
import { orderOut } from '../orders/index.js';

export const offerParams = z.object({ id: z.uuid(), offerId: z.uuid() });

/** The public contract. Keep it to exactly these fields; richer data belongs on the board. */
export const offersOut = z.object({
  offers: z.array(z.object({ offer_id: z.string(), order_id: z.string() })),
});

export const acceptOut = z.object({
  offer_id: z.string(),
  order_id: z.string(),
  status: z.literal('ACCEPTED'),
  order: orderOut,
});

export const stopOut = z.object({
  type: z.enum(['PICKUP', 'DROP']),
  order_id: z.string(),
  lat: z.number(),
  lng: z.number(),
});

export const boardOut = z.object({
  online: z.boolean(),
  position: latLngOut.nullable(),
  capacity: z.number().int(),
  load: z.number().int(),
  offers: z.array(
    z.object({
      offer_id: z.string(),
      order_id: z.string(),
      restaurant_name: z.string(),
      pickup: latLngOut,
      drop: latLngOut,
      distance_m: z.number().int(),
      expires_at: isoDate,
      seconds_left: z.number(),
    }),
  ),
  orders: z.array(orderOut),
  stops: z.array(stopOut).meta({ description: 'Remaining stops in the order to visit them' }),
});
export type Board = z.infer<typeof boardOut>;

export const adminDispatch = z.object({
  surge: z.object({
    active: z.boolean(),
    waiting: z.number().int(),
    free_slots: z.number().int(),
  }),
  stats: z.object({
    window_minutes: z.number().int(),
    orders_by_status: z.record(z.string(), z.number().int()),
    assigned: z.number().int(),
    time_to_assign_p50_seconds: z.number().nullable(),
    time_to_assign_p95_seconds: z.number().nullable(),
  }),
  riders: z.array(
    z.object({
      id: z.string(),
      capacity: z.number().int(),
      load: z.number().int(),
      online: z.boolean(),
      position: latLngOut.nullable(),
      last_seen: isoDate.nullable(),
    }),
  ),
});
export type AdminDispatch = z.infer<typeof adminDispatch>;

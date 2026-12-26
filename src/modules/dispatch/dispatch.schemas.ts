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

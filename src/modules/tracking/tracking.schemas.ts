import { z } from 'zod';
import { isoDate } from '../../platform/schemas.js';
import { orderOut } from '../orders/index.js';
import { DELAY_REASONS } from './delay.js';

export const eta = z.object({
  eta_seconds: z.number().int().nullable(),
  eta_at: isoDate.nullable(),
  distance_km: z.number().nullable().optional(),
  speed_kmh: z.number().nullable().optional(),
});
export type Eta = z.infer<typeof eta>;

export const riderLocation = z.object({
  rider_id: z.string(),
  lat: z.number(),
  lng: z.number(),
  recorded_at: isoDate,
  online: z.boolean(),
});
export type RiderLocation = z.infer<typeof riderLocation>;

/** Sent once per connection, as the `snapshot` event. */
export const snapshot = z
  .object({
    order: orderOut,
    status: z.string(),
    rider_location: riderLocation.nullable(),
    delay_reason: z.enum(DELAY_REASONS),
    ...eta.shape,
  })
  .meta({ id: 'TrackSnapshot' });
export type Snapshot = z.infer<typeof snapshot>;

export const adminOrders = z.object({
  orders: z.array(z.object({ order: orderOut, delay_reason: z.enum(DELAY_REASONS) })),
});

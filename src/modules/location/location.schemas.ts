import { z } from 'zod';
import { isoDate } from '../../platform/schemas.js';

export const locationOut = z.object({
  rider_id: z.string(),
  lat: z.number(),
  lng: z.number(),
  recorded_at: isoDate,
});

import { z } from 'zod';

export const riderOut = z.object({
  id: z.string(),
  capacity: z.number().int(),
  load: z.number().int(),
});
